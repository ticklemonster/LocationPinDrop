# Location Pin-Drop Components

Sometimes it is helpful to allow someone to use a map to identify an address, but there is no standard Salesforce component for a pin-drop. The standard [lightning-map](https://developer.salesforce.com/docs/platform/lightning-component-reference/guide/lightning-map.html?type=Develop) component allows display only.

Here are two example components that use different approaches to provide a map that can be used to set a Location and Address in Salesforce.  These examples use the [Location](https://developer.salesforce.com/docs/atlas.en-us.object_reference.meta/object_reference/sforce_api_objects_location.htm) and [Address](https://developer.salesforce.com/docs/atlas.en-us.object_reference.meta/object_reference/sforce_api_objects_address.htm) obects, and requires appropriate licences (e.g. Field Service or an Industry cloud).

## General Use and Configuration

Both components are configurable for use in Lightning, Experience Cloud, and Flow. Drop the component on a Location Record page (or provide a recordId in Flow). 

### Using the pin drop map
The map will show the current latitude/longitude from the Location and the address detail from the related Location.VisitorAddress.

If there is a location but no Address, the component will attempt to reverse-geocode the location to find an address.  If there is an Address and no location, the component will attempt to geocode the address to find the latitude/longitude.

You can:
- Click on the marker to bring up the address details.

- Click on the map to drop a pin at that location and attempt to find an address.

- Press the "Reset" button to return the map to the record location.

- Press the "Find My Location" button to use the browser geocoding to find the current location and drop a marker at that location.  This will require a compatible browser and permissions.

- Press the "Save" button to update the Location and Address records (creating a new Address if needed).

- If enabled, click on the search, enter an address and press Enter in the search bar to find a location.


### Configuring the components
They include checkbox settings to:

- Show detail pane: Shows a panel below the map with the current latitude, longitude and address for the dropped pin.

- Show location search: Enables a search panel so that you can type an address search to locate the map (not currently enabled on the Google Maps version).

- Auto update adddress: Will automatically save updates to the address (Location.VisitorAddress) when a pin is dropped and geolocation finds an address.

- Auto update location: Will autoamtically save updates to the Location when a pin is dropped or a typed address can be resolved.

The Leaflet.js component provides an additional option for:

- Tile Provider Class: the name of a custom Apex class to use an alternate tile provider (see details, below).


## Google Maps Pin Drop for Location

This component uses Google Maps Javascript API.  Due to limitations with Lightning Web Security it requires a Visualforce page to run Google Maps in an iFrame, with an LWC wrapper. 

### Install the components:
- Pin_Drop_Settings__c: A custom setting used to store the API Key for Google Maps (used in the GoogleMapsVf page to fetch the API from Google). 

- GoogleMapVf.page - the Visualforce page that runs Google Maps Javascript API is embedded in the LWC.

- locationPinDropGoogle LWC - the LWC that provides the UI. Add this to your Location detail page.

- GoogleMapsJS.cspTrustedSite - a Trusted Site entry for  https://maps.googleapis.com

### Configuration:
- Configure the API Key in **Setup / Custom Code / Custom Settings / Pin Drop Settings / Maps API Key**. 

  This component requires an API key with access to Google Maps Javascript and Geocoding APIs (and Places API if using the lookup). 

- Drop the component onto a Location record detail page.


## Leaflet.js Pin Drop for Location

This component uses Leaflet.js for mapping, which can run under Lightning Web Security and allow you to plug-in different map tiles and geolocation providers.  The default install uses [OpenStreetMap](https://www.openstreetmap.org/) as the tile provider and [Nominatim](https://nominatim.org/) for geolocation using openstretmap. 

These are free to use **for testing** but not for heavy production use.  See the OSMF [API Usage policy](https://operations.osmfoundation.org/policies/api/), [Tile Usage Policy](https://operations.osmfoundation.org/policies/tiles/) and the [Nominatim Usage Policy](https://operations.osmfoundation.org/policies/nominatim/)

### Installation

For a minimal installation:
- cspTrustedSites/OpenStreetMap and Nominatim - The OpenStreetMap (https://*.tile.openstreetmap.org) and Nominatim sites (https://nominatim.openstreetmap.org) are required.
- staticresources/leaflet - includes the Leaflet.js 1.9.4 (https://leafletjs.com/) and Leaflet Control Geocode 3.3.1 (https://github.com/perliedman/leaflet-control-geocoder).  It includes modified CSS for Leaflet to deal with z-Index layering issues when placed on Lightning pages.
- LocationPinDropLeaflet - the LWC that provides the mapping and the interface.

Additional configuration is available for this component. 
- The *tileProviderClass* setting can be used to configure a custom Apex class to provide URLs for an alternate tile layer. Deploy the **TileLayerProvider** and **TileLayerDispatcher** classes, create your custom class and provide the name of your Apex class in the sttings.
  - The component uses the *TileLayerDispatcher* Apex class to call your custom Apex.  Your class should implement the *TileLayerProvider* class.

    `public without sharing class YourClassName implements TileLayerProvider`

    This requires one function: 

    `public List<String> getTileLayerUrl() { }`

    that returns an array of two strings:    
    
    [0] the URL for connecting to the tile layer
    
    [1] the Attribution for the tile layer

    An example for Google Maps is included (GooleMapsTilesProvider), which also requires matching remoteSiteSettings and an API key to be provided.
  
### Configuration
- Drop the component on a Location record detail page.


## Notes on API Keys

The API Key for Google Maps is used in the Visualforce page and keys for alternate providers for leaflet would also be exposed. This is the same as the base lightning-map component provided by Salesforce, which embeds an API key.

The client browser fetches map tiles directly.  While it is possible to proxy the requests via Salesforce and secure the API key, this is likely to reduce performance and consume significant Salesforce resources.  The recommendation from map tile providers like Google, is to secure use of the API Key by policy (e.g. restrict the domains and available keys) and to monitor them regularly for use - accepting that use of an API Key in a client application makes it potentially visible.  See [Google Maps Platform securiy guidance](https://developers.google.com/maps/api-security-best-practices) for detail.

API Keys may also be embedded in your custom Apex Tile Provider class.

An example policy for Google API Key using the Google Maps LWC could be:
- Restrict websites to your domains (XXX.lightning.force.com, XXX.my.salesforce.com. XXX.my.site.com, XXX.vf.force.com)
- Restrict keys to the Maps JavaScript API, Geocoding API, and Places API (if allowing the search widget) 