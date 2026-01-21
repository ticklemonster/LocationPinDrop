import { LightningElement, api, wire } from 'lwc';
import { getFieldValue, createRecord, getRecord, updateRecord } from 'lightning/uiRecordApi';
import { RefreshEvent } from "lightning/refresh";
import Toast from 'lightning/toast';

import LOCATION_ID from '@salesforce/schema/Location.Id';
import LOCATION_LATITUDE from '@salesforce/schema/Location.Latitude';
import LOCATION_LONGITUDE from '@salesforce/schema/Location.Longitude';
import LOCATION_ADDRESSID from '@salesforce/schema/Location.VisitorAddressId';
import LOCATION_STREET from '@salesforce/schema/Location.VisitorAddress.Street';
import LOCATION_CITY from '@salesforce/schema/Location.VisitorAddress.City';
import LOCATION_STATE from '@salesforce/schema/Location.VisitorAddress.State';
import LOCATION_POSTCODE from '@salesforce/schema/Location.VisitorAddress.PostalCode';
import LOCATION_COUNTRY from '@salesforce/schema/Location.VisitorAddress.Country';

const FIELDS = [LOCATION_ID, LOCATION_LATITUDE, LOCATION_LONGITUDE, LOCATION_ADDRESSID];
const OPTIONAL_FIELDS = [LOCATION_STREET, LOCATION_CITY, LOCATION_STATE, LOCATION_POSTCODE, LOCATION_COUNTRY];
    
export default class LocationPinDropGoogle extends LightningElement {
    @api recordId;
    @api latitude;
    @api longitude;
    @api street;
    @api city;
    @api state;
    @api postcode;
    @api country;
    
    @api showDetailPane = false;
    @api showLocationSearch = false;
    @api updateAddress = false;
    @api updateGeolocation = false;

    _originalLocation = null;
    _originalAddress = null;
    _isMapLoaded = false;
    _isLocating = false;

    @wire(getRecord, {
        recordId: '$recordId',
        fields: FIELDS,
        optionalFields: OPTIONAL_FIELDS,
    })
    getCurrentLocation({error, data}) {
         if (error) {
            console.error('Error fetching current location:', error);
        } else if (data && data !== undefined) {
            console.debug('Changed location data:', data);

            const lat = parseFloat(getFieldValue(data, LOCATION_LATITUDE));
            const lng = parseFloat(getFieldValue(data, LOCATION_LONGITUDE));
            this._originalLocation = { lat, lng };
            const hasPositionChanged = (lat !== this.latitude || lng !== this.longitude);
            
            // save the retrieved location...
            this._originalAddress = {
                id: getFieldValue(data, LOCATION_ADDRESSID),
                street: getFieldValue(data, LOCATION_STREET),
                city: getFieldValue(data, LOCATION_CITY),
                state: getFieldValue(data, LOCATION_STATE),
                postcode: getFieldValue(data, LOCATION_POSTCODE),
                country: getFieldValue(data, LOCATION_COUNTRY),
            };
            const hasAddressChanged = (this._originalAddress.street !== this.street ||
                this._originalAddress.city !== this.city ||
                this._originalAddress.state !== this.state ||
                this._originalAddress.postcode !== this.postcode ||
                this._originalAddress.country !== this.country);

            // update the current location
            this.latitude = lat;
            this.longitude = lng;
            this.street = this._originalAddress.street;
            this.city = this._originalAddress.city;
            this.state = this._originalAddress.state;
            this.postcode = this._originalAddress.postcode;
            this.country = this._originalAddress.country;

            if (hasPositionChanged || hasAddressChanged) {
                console.log(`Current location has changed, send update to map.`);
                this.updateMapView();
            }
        }
    };

    connectedCallback() {
        // Listen for the message from the Visualforce iframe
        window.addEventListener("message", this.handleMessage.bind(this));
    }

    disconnectedCallback() {
        window.removeEventListener("message", this.handleMessage.bind(this));
    }

    iframeLoaded() {
        this._isMapLoaded = true;
        this.updateMapView();
    }

    updateMapView() {
        if (!this._isMapLoaded) return;

        // Send coordinate info to the Google maps iframe
        const vfWindow = this.template.querySelector('iframe');
        if (this.latitude && this.longitude && vfWindow && vfWindow.contentWindow) {
            console.log(`Send current location+address to map: (${this.latitude},${this.longitude}) ${this.formatAddress()}`);

            vfWindow.contentWindow.postMessage({
                type: 'SET_VIEW',
                position: { lat: this.latitude, lng: this.longitude },
                address: { street: this.street, city: this.city, state: this.state, postcode: this.postcode, country: this.country },
                title: this.formatAddress(),
            }, '*');
        }
        else if((this.street || this.state || this.city || this.postcode) && vfWindow && vfWindow.contentWindow) {
            console.log(`Send current address to map: ${this.formatAddress()}`);
            vfWindow.contentWindow.postMessage({
                type: 'SET_VIEW',
                address: { street: this.street, city: this.city, state: this.state, postcode: this.postcode, country: this.country },
                title: this.formatAddress(),
            }, '*')
        }
    }

    formatAddress() {
        return [this.street, this.city, this.state, this.postcode, this.country]
            .filter((v) => v && v.toString().trim().length > 0)
            .join(', ');
    }

    handleMessage(event) {
        // Receive an event from the iFrame (i.e. from user interaction with the map)
        // Security Check: Verify event.origin here if possible
        if (event.data.type == 'POSITION') {
            console.log('LWC received POSITION from map', event.data);
            this.latitude = event.data.latitude;
            this.longitude = event.data.longitude;

            if (this.updateGeolocation) this.saveLocation();
        }
        else if (event.data.type == 'ADDRESS') {
            console.log('LWC received ADDRESS from map', event.data);
            this.street = event.data.address?.street || null;
            this.city = event.data.address?.city || null;
            this.state = event.data.address?.state || null;
            this.postcode = event.data.address?.postcode || null;
            this.country = event.data.address?.country || null;

            if (this.updateAddress) this.saveAddress();
        }
        else {
            console.debug('Unhandled message from map', event.data)
        }
    }

    handleReset() {
        const hasPositionChanged = (this.latitude !== this._originalLocation.lat || this.longitude !== this._originalLocation.lng);
        const hasAddressChanged = (this.street !== this._originalAddress.street ||
            this.city !== this._originalAddress.city ||
            this.state !== this._originalAddress.state ||
            this.postcode !== this._originalAddress.postcode ||
            this.country !== this._originalAddress.country
        );
        
        this.latitude = this._originalLocation.lat;
        this.longitude = this._originalLocation.lng;
        this.street = this._originalAddress.street;
        this.city = this._originalAddress.city;
        this.state = this._originalAddress.state;
        this.postcode = this._originalAddress.postcode;
        this.country = this._originalAddress.country;

        if (hasPositionChanged || hasAddressChanged) {
            this.updateMapView();
        } 
    }

    get isLocating() {
        return this._isLocating;
    }
    handleLocate() {
        this._isLocating = true;

        // Try HTML5 geolocation.
        if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
                (position) => {
                    // set the location
                    this.latitude = position.coords.latitude;
                    this.longitude = position.coords.longitude;
                    // clear the address
                    this.street = null;
                    this.city = null;
                    this.state = null;
                    this.postcode = null;
                    this.country = null;
                    // upate the map
                    this.updateMapView();

                    this._isLocating = false;
                }, 
                (error) => {
                    Toast.show({ label: "Unable to update location", message: error.message, variant: "error"});
                    this._isLocating = false;
                }
            );
        } else {
            // Browser doesn't support Geolocation
            Toast.show({ label: "Geolocation is not available", variant: "error" });
            this._isLocating = false;
        }
    }

    get isUnchanged() {
        return (this._originalAddress && this._originalLocation &&
            this.latitude === this._originalLocation.lat && this.longitude === this._originalLocation.lng &&
            this.street === this._originalAddress.street && this.city === this._originalAddress.city &&
            this.state === this._originalAddress.state && this.postcode === this._originalAddress.postcode &&
            this.country === this._originalAddress.country);
    }

        // user action to save the current map pin back to 
    async handleSave() {
        this.saveLocation();
        this.saveAddress();
        this.dispatchEvent( new RefreshEvent() );
    }

    async saveLocation() {
        if (!this._originalLocation || this.latitude !== this._originalLocationlat || this.longitude !== this._originalLocation.lng) {
            console.debug(`Update location data from ${this._originalLocation} to (${this.latitude}, ${this.longitude})`);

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
                Toast.show({ label: "Location updated", message: `Location set to (${this.latitude},${this.longitude})`, variant: "success"});
                // this.dispatchEvent( new RefreshEvent() );
            }
            catch(error) {
                console.error(`Error updating location lat/lng data`, error);
                Toast.show({ label: "Error updating Location record", message: error.body.message, variant: "error"});
            };
        } else {
            console.debug('Location not changed (nothing to save))');            
        }

    }

    async saveAddress() {
        if (this._originalAddress.id && (this.street !== this._originalAddress.street || this.city !== this._originalAddress.city || this.state !== this._originalAddress.state || this.postcode !== this._originalAddress.postcode)) {
            console.debug(`Update Location.VisitorAddress ${this.formatAddress()}`);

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
                Toast.show({ label: "Address updated", message: `Address: ${this.formatAddress()}`, variant: "success"});
                // this.dispatchEvent( new RefreshEvent() );
            }
            catch(error) {
                console.error(`Error updating Address data`, error);
                Toast.show({ label: "Error updating Address record", message: error.body.message, variant: "error"});
            };

        }

        else if (!this._originalAddress.id && (this.street || this.city || this.state || this.postcode || this.country)) {
            // Try to create and associate a new address record
            console.debug(`Create new Address ${this.formatAddress()}`);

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
                
                // Now link the new record back into the Location record?
                const updateLocationInput = {
                    fields: {
                        "Id": this.recordId,
                        "VisitorAddressId": result.id
                    }
                }
                await updateRecord(updateLocationInput);

                // Show the update and refresh data in the form?
                Toast.show({ label: "Address created", message: `New address record created: ${this.formatAddress()}`, variant: "success"}),
                this.dispatchEvent( new RefreshEvent() );
            }
            catch(error) {
                console.error(`Error creating Address record`, error);
                Toast.show({ label: "Error updating Address record", message: error.body.message, variant: "error"});
            };
            
        }
    }


}