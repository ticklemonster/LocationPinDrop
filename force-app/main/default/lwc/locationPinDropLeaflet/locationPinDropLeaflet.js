import { LightningElement, api, wire } from 'lwc';
import { loadScript, loadStyle } from 'lightning/platformResourceLoader';
import { createRecord, getRecord, updateRecord } from 'lightning/uiRecordApi';
import { RefreshEvent } from "lightning/refresh";
import getTileLayerUrl from '@salesforce/apex/TileLayerDispatcher.getTileLayerUrl';
import Toast from 'lightning/toast';
import Leaflet from '@salesforce/resourceUrl/leaflet';

const LATLNG_DEFAULT = [-31.9523, 115.8613];    // Perth, WA
const ZOOM_DEFAULT = 12;
const ZOOM_CODED = 18;

const DEFAULT_TILE_LAYER_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const DEFAULT_TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

// TODO: Allow switch of geocoder service too!
const GeocodeProvider = 'Nominatim';
const GeocodeProviderKey = null;

export default class LocationPinDropLeaflet extends LightningElement {
    @api recordId;

    @api street;
    @api city;
    @api state;
    @api postcode;
    @api country;
    @api latitude;
    @api longitude;
    @api updateAddress = false;
    @api updateGeolocation = false;

    @api showDetailPane = false;
    @api showLocationSearch = false;
    @api tileProviderClass = null;

    _map = null;
    _marker = null;
    _locating = false;
    _originalLocation = null;
    _originalAddress = null;


    // Fetch current Location record's geolocation and address
    @wire(getRecord, {
        recordId: '$recordId',
        fields: ['Location.Id', 'Location.Name', 'Location.Latitude', 'Location.Longitude', 'Location.VisitorAddressId'], 
        optionalFields: ['Location.VisitorAddress.Street', 'Location.VisitorAddress.City', 'Location.VisitorAddress.State', 'Location.VisitorAddress.PostalCode', 'Location.VisitorAddress.Country'],
        // modes: ['View'],    // TODO: add edit if allowed by options
    })
    getCurrentLocation({error, data}) {
        console.debug(`pinDrop:getCurrentLocation for ${this.recordId}...`);
        if (error) {
            console.error('Error fetching current location:', error);
        } else if (data && data !== undefined) {
            console.debug(`getCurrentLocation result:  ${JSON.stringify(data)}`);
            this.latitude = data.fields.Latitude.value;
            this.longitude = data.fields.Longitude.value;
            this.city = data.fields.VisitorAddress.value?.fields.City?.value;
            this.street = data.fields.VisitorAddress.value?.fields.Street?.value;
            this.state = data.fields.VisitorAddress.value?.fields.State?.value;
            this.postcode = data.fields.VisitorAddress.value?.fields.PostalCode?.value;
            this.country = data.fields.VisitorAddress.value?.fields.Country?.value;

            this._originalLocation = [this.latitude, this.longitude];
            this._originalAddress = {
                id: data.fields.VisitorAddressId.value,
                street: this.street,
                city: this.city,
                state: this.state,
                postcode: this.postcode,
                country: this.country
            }

            if (this._map) this.updateMapView();
        } 
    }

    connectedCallback() {

        // Load the libraries and styles ...
        Promise.all([
            loadStyle(this, Leaflet + '/leaflet.css'),
            loadScript(this, Leaflet + '/leaflet.js'),
            loadStyle(this, Leaflet + '/Control.Geocoder.css'),
            loadScript(this, Leaflet + '/Control.Geocoder.js'),
        ]).then(() => {
            this.initMap();
        })                    
    }

    // renderedCallback() {
    // }

    initMap() {
        // initialise the map with the default location and zoom
        const el = this.template.querySelector('.leaflet');
        console.debug(`pinDrop: creating map at element`, el);
        this._map = L.map(el);
        console.debug(`pinDrop: created leaflet map`, this._map);

        // create a default geocoder using Control plugin
        try {

            this._geocoder = new L.Control.Geocoder[GeocodeProvider]({
                apiKey: GeocodeProviderKey
            });
            if (!this._geocoder || typeof this._geocoder.geocode !== 'function' || typeof this._geocoder.reverse !== 'function') {
                throw new Error('Geocoder ' + GeocodeProvider + ' is not valid');
            }
            console.debug(`pinDrop: Geocoding provider: ${GeocodeProvider}`);
        
            const geocoderControl = new L.Control.Geocoder({
                geocoder: this._geocoder
            });
            if (this.showLocationSearch) {
                // add the geocoder to the map, if configured.
                geocoderControl.addTo(this._map);
            }
        } catch (error) {
            console.warn('Error loading geocoder. ', error.message);
        }

        // centre the map
        if (this.latitude && this.longitude) {
            this._map.setView([this.latitude, this.longitude], ZOOM_CODED);
        } else {
            this._map.setView(LATLNG_DEFAULT, ZOOM_DEFAULT);
        }

        // determine the tile layer from configuration
        if (this.tileProviderClass != null && this.tileProviderClass.trim().length > 0) {
            getTileLayerUrl({providerClass: this.tileProviderClass})
            .then((result) => {
                if (!Array.isArray(result) || result.length < 1) {
                    console.warn(`pinDrop: No tile path found for ${this.tileProviderClass}. Revert to default`);
                    Toast.show({ label: 'Tile layer not configured correctly - check your tile provider class.', variant: 'warning' });
                    L.tileLayer(DEFAULT_TILE_LAYER_URL, {
                        maxZoom: 19,
                        attribution: DEFAULT_TILE_ATTRIBUTION
                    }).addTo(this._map);
                } else {
                    console.debug(`pinDrop: retrieved tile layer url from ${this.tileProviderClass}`);
                    L.tileLayer(result[0], {
                        maxZoom: 19,
                        attribution: result[1] || DEFAULT_TILE_ATTRIBUTION
                    }).addTo(this._map);
                }
                    
            })
            .catch((err) => {
                console.warn(`pinDrop: Error loading tile layer. Revert to default`, err);
                Toast.show({ label: 'Unable to fetch configured tile layer - using default', variant: 'warning' });
                L.tileLayer(DEFAULT_TILE_LAYER_URL, {
                    maxZoom: 19,
                    attribution: DEFAULT_TILE_ATTRIBUTION
                }).addTo(this._map);
            });
        } else {
            console.debug(`pinDrop: Attaching default tile layer ...`);
            L.tileLayer(DEFAULT_TILE_LAYER_URL, {
                maxZoom: 19,
                attribution: DEFAULT_TILE_ATTRIBUTION
            }).addTo(this._map);
        }

        // set up the event handlers
        this._map.on('click', this.onMapClick.bind(this));
        this._map.on('locationfound', this.onLocationFound.bind(this));
        this._map.on('locationerror', this.onLocationError.bind(this));

        // update the view to the current record
        this.updateMapView();
    }

    // update the map location based on the current state
    updateMapView() {
        if (!this._map) return;

        // if there is a lat/lng then centre the map and drop a pin
        if (this.latitude && this.longitude) {
            const latlng = new L.LatLng(this.latitude, this.longitude);
            this._map.setView(latlng, ZOOM_CODED);
            this.dropMarker(latlng, { title: 'Current Location' });

            // if there is an address for this marker, add the popup
            if (this._marker && (this.street || this.city || this.state || this.postcode || this.country)) {
                this._marker.bindPopup( this.formatAddress() ).openPopup();
            } 
            // otherwise try to lookup the address with a reverse geocode
            else {
                this.reverseGeocode(latlng);
            }
        }
        // if there is no lat/lng but there is an address, try to look it up
        else if (this.street || this.city || this.state || this.postcode || this.country)
        {
            this.geocode(this.formatAddress());
        }

    }
    
    // drops a marker on the map or updates the existing marker (there is only one)
    dropMarker(latlng, options = {}) {
        if (this._marker) {
            this._marker.remove();
        }

        this._marker = L.marker(latlng, options);
        this._marker.addTo(this._map);
    }

    // Looks up an address string using the geocoder
    geocode(address_string) {
        console.debug(`PinDrop: Request to geocode address: ${address_string}`);
        this._geocoder.geocode(address_string)
            .then((result) => {
                console.debug(' - geoding address raw result:', result);
                const data = result[0].properties;  // assume the first item is the best match
                this.latitude = data.lat;
                this.longitude = data.lon;
                console.debug(`PinDrop: geocode result ${data.name} @ ${data.lat},${data.lon}`);
                this._map.setView([data.lat, data.lon], ZOOM_CODED);
                this.dropMarker([data.lat, data.lon]);
                this._marker.bindPopup(data.display_name).openPopup();

                if (this.updateGeolocation) this.saveLocation();
            })
            .catch((error) => {
                console.error('Geocode failed. Error: ' + error.message, error);
            });
    }

    // Looks up a [lat,lng] using the reverse geocoder
    reverseGeocode(latlng) {
        console.debug(`PinDrop: Request to reverse geocode latlng: ${latlng}`);
        this._geocoder.reverse(latlng, this._map.options.crs.scale(this._map.getZoom()))
        .then((result) => {
            console.debug(' - geocoding latlng raw result:', JSON.stringify(result));

            const data = result[0].properties;  // assume the first item is the best match
            this.street = ((data.address?.house_number || '') + ' ' + data.address?.road).trim();
            this.city = data.address?.city || data.address?.suburb || data.address?.city_district;
            this.state = data.address?.state;
            this.postcode = data.address?.postcode;
            this.country = data.address?.country;
            
            console.log(`PinDrop: reverse geocode result: ${data.display_name} / ${this.formatAddress()}`);
            console.debug(`Reverse geocode data: ${JSON.stringify(data.address)}`);
            if (this._marker) {
                this._marker.bindPopup( data.display_name ).openPopup();
            }

            if (this.updateAddress) this.saveAddress();
        })
        .catch((error) => {
            console.error('Reverse geocode failed. Error: ' + error.message, error);
        });
    }

    // user interactions
    onMapClick(e) {
        console.debug(`PinDrop: Clicked on map at ${e.latlng} / layer ${e.layerPoint}`);
        this.latitude = e.latlng.lat;
        this.longitude = e.latlng.lng;
        this.dropMarker(e.latlng, { title: 'Updated Location' });
        this.reverseGeocode(e.latlng);
        if (this.updateGeolocation) this.saveLocation();
    }

    actionReset() {        
        if (this._marker) {
            this._marker.remove();
            this._marker = null;
        }

        this.latitude = this._originalLocation[0];
        this.longitude = this._originalLocation[1];
        this.street = this._originalAddress.street;
        this.city = this._originalAddress.city;
        this.state = this._originalAddress.state;
        this.postcode = this._originalAddress.postcode;
        this.country = this._originalAddress.country;

        if (!this._map) return;

        if (this.latitude && this.longitude) {
            this._map.setView([this.latitude, this.longitude], ZOOM_CODED);
            this.dropMarker([this.latitude, this.longitude], { title: 'current location'} );
            if (this._marker && (this.street || this.city || this.state || this.postcode || this.country)) {
                this._marker.bindPopup( this.formatAddress() ).openPopup();
            } else {
                this.reverseGeocode(L.LatLng(this.latitude, this.longitude));
            }
        } 
        else 
        {
            this._map.setView(LATLNG_DEFAULT, ZOOM_DEFAULT);
            if (this.street || this.city || this.state || this.postcode || this.country) {
                this.geocode(this.formatAddress());
            }
        }
    }

    // attempt to find my current location
    actionLocate() {
        if (this._map) {
            this._map.locate();
            this._locating = true;
        }
    }
    onLocationError(e) {
        console.error('Location error:', e);
        this._locating = false;

        Toast.show({
            label: 'Could not find your location',
            mode: 'dismissable',
            variant: 'error'
        })
    }
    onLocationFound(e) {
        console.log(`Location found ${e.latlng}`);
        this._locating = false;
        this._map.setView(e.latlng, ZOOM_CODED);
        this.dropMarker(e.latlng);
        this.reverseGeocode(e.latlng);

        Toast.show({
            label: 'Your location has been updated',
            mode: 'dismissable',
            variant: 'success'
        });

    }
    get isLocating() {
        return this._map && this._locating;
    }

    // user action to save the current map pin back to 
    async actionSave() {
        if (!this._marker) {
            console.debug('pinDrop: nothing to save (no marker)');
            Toast.show({ label: 'No location selected', variant: 'warning' });
            return;
        }

        // Do we need to update the location field?
        this.saveLocation();

        // Do we need to update the address record?
        this.saveAddress();

        this.dispatchEvent( new RefreshEvent() );

    }

    async saveLocation() {
        if (!this._originalLocation || this.latitude !== this._originalLocation[0] || this.longitude !== this._originalLocation[1]) {
            console.debug(`pinDrop: Update location data from ${this._originalLocation} to lat=${this.latitude}, lng=${this.longitude}`);

            // Create the recordInput object
            const recordInput = { 
                fields: {
                    "Id": this.recordId,
                    "Latitude": this.latitude,
                    "Longitude": this.longitude
                }
            };

            try {
                const result = await updateRecord(recordInput);
                console.debug(`pinDrop: updateRecord result ${JSON.stringify(result)}`);
                    
                // Show the update and refresh data in the form?
                Toast.show({ label: "Success", message: "Location updated", variant: "success"});
                // this.dispatchEvent( new RefreshEvent() );
            }
            catch(error) {
                console.error(`pinDrop: Error updating location lat/lng data`, error);
                Toast.show({ label: "Error updating Location record", message: error.body.message, variant: "error"});
            };


        } else {
            console.debug('pinDrop: Location not changed (nothing to save))');            
        }

    }

    async saveAddress() {
        if (this._originalAddress.id && (this.street !== this._originalAddress.street || this.city !== this._originalAddress.city || this.state !== this._originalAddress.state || this.postcode !== this._originalAddress.postcode)) {
            // Update the original address...
            const recordInput = { 
                fields: {
                    "Id": this._originalAddress.id,
                    "Street": this.street,
                    "City": this.city,
                    "State": this.state,
                    "PostalCode": this.postcode,
                    "Country": this.country,
                }
            };

            try {
                const result = await updateRecord(recordInput);
                console.debug(`pinDrop: updated location address data`, result);
                    
                // Show the update and refresh data in the form?
                Toast.show({ label: "Success", message: "Address updated", variant: "success"});
                // this.dispatchEvent( new RefreshEvent() );
            }
            catch(error) {
                console.error(`pinDrop: Error updating Address data`, error);
                Toast.show({ label: "Error updating Address record", message: error.body.message, variant: "error"});
            };

        }

        else if (this.street || this.city || this.state || this.postcode || this.country) {
            // Try to create and associate a new address record
            console.debug(`pinDrop: Create new address ${this.formatAddress()}`);

            // Create the recordInput object for Address
            const recordInput = {
                apiName: 'Address',
                fields: {
                    "ParentId": this.recordId,
                    "Street": this.street,
                    "City": this.city,
                    "State": this.state,
                    "PostalCode": this.postcode,
                    "Country": this.country,
                }
            };

            try {
                const result = await createRecord(recordInput);
                console.debug(`pinDrop: created new Address record`, result);
                
                // Now link the new record back into the Location record?
                const updateLocationInput = {
                    fields: {
                        "Id": this.recordId,
                        "VisitorAddressId": result.id
                    }
                }
                await updateRecord(updateLocationInput);
                console.debug(`pinDrop: updated location/address association`);

                // Show the update and refresh data in the form?
                Toast.show({ label: "Success", message: "Address updated", variant: "success"}),
                this.dispatchEvent( new RefreshEvent() );
            }
            catch(error) {
                console.error(`pinDrop: Error creating Address record`, error);
                Toast.show({ label: "Error updating Address record", message: error.body.message, variant: "error"});
            };
            
        }
    }

    formatAddress() {
        const parts = [this.street, this.city, this.state, this.postcode, this.country]
            .filter((v) => v && v.toString().trim().length > 0);

        return parts.join(', ');
    }

    get saveDisabled() {
        // console.debug('pinDrop: saveDisabled',
        //     'latitude: ', (Array.isArray(this._originalLocation) && this.latitude == this._originalLocation[0]),
        //     'longitude: ', (Array.isArray(this._originalLocation) && this.longitude == this._originalLocation[1]),
        //     'street: ', this.street == this._originalAddress?.street,
        //     'city: ', this.city == this._originalAddress?.city,
        //     'state: ', this.state == this._originalAddress?.state,
        //     'postcode: ', this.postcode == this._originalAddress?.postcode,
        //     'country: ', this.country == this._originalAddress?.country
        // )

        if (this._locating) return true;
        return (
            (Array.isArray(this._originalLocation) && this.latitude == this._originalLocation[0]) && 
            (Array.isArray(this._originalLocation) && this.longitude == this._originalLocation[1]) &&
            this.street == this._originalAddress?.street &&
            this.city == this._originalAddress?.city &&
            this.state == this._originalAddress?.state &&
            this.postcode == this._originalAddress?.postcode &&
            this.country == this._originalAddress?.country
        );
    }
}

/* 
 * Example reverse-geocoding response...
[
    { 
        "name": "Mounts Bay Road, Perth, City of Perth, Western Australia, 6000, Australia", 
        "html": " Mounts Bay Road <br/><span class=\"leaflet-control-geocoder-address-detail\">6000 Perth   </span><br/><span class=\"leaflet-control-geocoder-address-context\">Western Australia Australia</span>", 
        "center": { "lat": -31.9560108, "lng": 115.8555811 }, 
        "bbox": { "_southWest": { "lat": -31.9560108, "lng": 115.8555811 }, "_northEast": { "lat": -31.9560108, "lng": 115.8555811 } }, 
        "properties": { 
            "place_id": 29219352, 
            "licence": "Data © OpenStreetMap contributors, ODbL 1.0. http://osm.org/copyright", 
            "osm_type": "way", 
            "osm_id": 469344389, 
            "lat": "-31.9560108", 
            "lon": "115.8555811", 
            "class": "highway", 
            "type": "primary", 
            "place_rank": 26, 
            "importance": 0.053408187228198636, 
            "addresstype": "road", 
            "name": "Mounts Bay Road", 
            "display_name": "Mounts Bay Road, Perth, City of Perth, Western Australia, 6000, Australia", 
            "address": { "road": "Mounts Bay Road", "city_district": "Perth", "city": "Perth", "county": "City of Perth", "state": "Western Australia", "ISO3166-2-lvl4": "AU-WA", "postcode": "6000", "country": "Australia", "country_code": "au" }, 
            "boundingbox": ["-31.9560510", "-31.9559801", "115.8552032", "115.8558953"] 
        } 
    }
]
    */
