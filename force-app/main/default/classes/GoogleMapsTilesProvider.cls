public without sharing class GoogleMapsTilesProvider implements TileLayerProvider {

    static String SERVER_API_KEY = 'API_KEY';
    static String CLIENT_API_KEY = 'API_KEY';

    public List<String> getTileLayerUrl() {
        // return an array of strings:
        // [0] the URL for connecting to the tile layer
        // [1] the Attribution for the tile layer

        // First - we need to get the session key...
        HttpRequest req = new HttpRequest();
        req.setEndpoint('https://tile.googleapis.com/v1/createSession?key=' + SERVER_API_KEY);
        req.setMethod('POST');
        req.setHeader('Content-Type', 'application/json');
        req.setBody('{ "mapType": "roadmap", "language": "en", "region": "AU" }');

        // Send off the request and get the response...
        System.debug('Requsting session key...');
        Http http = new Http();
        HttpResponse res = http.send(req);
        if (res.getStatusCode() == 200) {
            // parse the response...
            System.debug('Requsting session key... OK');
            Map<String, Object> session = (Map<String,Object>) JSON.deserializeUntyped(res.getBody());
            System.debug('Requsting session key... ' + (String)session.get('session'));
            if (session.containsKey('session') && session.get('session') != null) {
                // substitute in the session key...
                String session_key = (String) session.get('session');
                return new List<String>{ 
                    'https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?session=' + session_key + '&key=' + CLIENT_API_KEY + '&orientation=0',
                    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="maps.google.com">Google Maps</a>'
                };
            }
        } else {
            System.debug('Error fetching Google maps tile session: ' + res.getStatusCode() + ' ' + res.getStatus());
        }

        return new List<String>();
        
    }
}

