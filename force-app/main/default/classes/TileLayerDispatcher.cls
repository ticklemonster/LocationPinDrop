public with sharing class TileLayerDispatcher {
    @AuraEnabled
    public static List<String> getTileLayerUrl(String providerClass) {
        System.debug('Lookup tile layer using class: ' + providerClass);

        try {
            Type t = Type.forName(providerClass);
            Assert.isNotNull(t, 'Unable to find class: ' + providerClass);
            
            TileLayerProvider provider = (TileLayerProvider)t.newInstance();
            return provider.getTileLayerUrl();
        }
        catch (Exception e) {
            System.debug('Error: ' + e.getMessage());
        }
        return new List<String>();
    }
}