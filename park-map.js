    // Bay Area Parks: one Explore Map page (the 06 wireframe from the 28 Nov session):
    // the list and the map side by side on wide screens, the map with a list sheet on phones.
    const searchInput = document.getElementById("park-search");
    const searchForm = document.getElementById("park-search-form");
    const searchTags = document.getElementById("search-tags");
    const typeFilter = document.getElementById("type-filter");
    const sortOrder = document.getElementById("sort-order");
    const clearFiltersButton = document.getElementById("clear-filters");
    const resultsClearButton = document.getElementById("results-clear");
    const parkCount = document.getElementById("park-count");
    const emptyState = document.getElementById("empty-state");
    const appShell = document.querySelector("main.map-shell");
    const sidebar = document.getElementById("explore-view");
    const mapStatus = document.getElementById("map-status");
    const mapSection = document.querySelector(".map-panel");
    const mapFrame = document.querySelector(".map-frame");
    const parkGrid = document.getElementById("park-grid");
    const quickChips = document.getElementById("quick-chips");
    const chipsNextButton = document.getElementById("chips-next");
    const pagination = document.getElementById("pagination");
    const paginationPages = document.getElementById("pagination-pages");
    const paginationRange = document.getElementById("pagination-range");
    const listSentinel = document.getElementById("list-sentinel");
    const sheetHandle = document.getElementById("sheet-handle");
    const sheetHandleLabel = document.getElementById("sheet-handle-label");
    const mapExpandButton = document.getElementById("map-expand");
    const searchAreaButton = document.getElementById("search-area");
    const showListButton = document.getElementById("show-list");
    const showMapButton = document.getElementById("show-map");
    const filtersDialog = document.getElementById("filters-dialog");
    const typeOptions = document.getElementById("type-options");
    const cityOptions = document.getElementById("city-options");
    const amenityCommon = document.getElementById("amenity-common");
    const amenitySports = document.getElementById("amenity-sports");
    const filtersClearButton = document.getElementById("filters-clear");
    const filtersShowButton = document.getElementById("filters-show");
    const parkDetails = document.getElementById("park-details");
    const parkDetailsThumb = document.getElementById("park-details-thumb");
    const parkDetailsTitle = document.getElementById("park-details-title");
    const parkDetailsLocation = document.getElementById("park-details-location");
    const parkDetailsAddress = document.getElementById("park-details-address");
    const parkDetailsDirections = document.getElementById("park-details-directions");
    const parkDetailsAmenities = document.getElementById("park-details-amenities");
    const parkDetailsEvents = document.getElementById("park-details-events");
    const parkDetailsWebsite = document.getElementById("park-details-website");
    const parkDetailsNoWebsite = document.getElementById("park-details-no-website");
    const activeAmenityTags = new Set();
    const realParks = [
    {
        "name": "Payne Ave Friendship Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.30212254367423,
        "lng": -121.9555451482721,
        "address": "3257 Payne Avenue",
        "category": "Children's / Playground Park",
        "amenities": [
            "Basketball court",
            "Bike rack",
            "Game tables",
            "Parking",
            "Playground 2-5",
            "Playground 5-12",
            "Parcourse",
            "Picnic Area"
        ]
    },
    {
        "name": "Fuller Avenue Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.31788587329898,
        "lng": -121.8932481425457,
        "address": "Fuller Ave. & Delmas Ave.",
        "category": "City Park / General Recreation",
        "amenities": [
            "Bocce ball court",
            "Horseshoe court",
            "Game Tables"
        ]
    },
    {
        "name": "Paul Moore Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.27144998265821,
        "lng": -121.8900655557621,
        "address": "1426 Hillsdale Ave",
        "category": "Children's / Playground Park",
        "amenities": [
            "Basketball court",
            "Pickleball",
            "Playground 2-5",
            "Playground 5-12",
            "Playground all ages",
            "Sand play area",
            "Soccer field",
            "Softball field"
        ]
    },
    {
        "name": "Vista Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.26307265109029,
        "lng": -121.8507441418585,
        "address": "475 Hyde Park Dr.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Basketball court",
            "Parking",
            "Pickleball",
            "Playground 2-5",
            "Playground 5-12",
            "Sand play area",
            "Drinking Fountain",
            "Pickle Ball"
        ]
    },
    {
        "name": "Agnew Park",
        "city": "Santa Clara",
        "region": "South Bay",
        "lat": 37.382,
        "lng": -121.967,
        "address": "2150 Agnew Road, Santa Clara, CA 95054",
        "category": "Children's / Playground Park",
        "amenities": [
            "Basketball court",
            "Picnic area",
            "Playground all ages"
        ]
    },
    {
        "name": "Guadalupe River Trail - Reach A",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.42176255567326,
        "lng": -121.9718072865795,
        "address": "Gold St to Hwy 237",
        "category": "Trail / Greenway",
        "amenities": [
            "Drinking fountain"
        ]
    },
    {
        "name": "Ryland Dog Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.34187812414856,
        "lng": -121.8981466140633,
        "address": "Ryland St. & N. San Pedro St.",
        "category": "Dog Park",
        "amenities": [
            "Dog park",
            "Drinking fountain"
        ]
    },
    {
        "name": "Joyce Ellington Branch Library",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.34975586174691,
        "lng": -121.8870472822773,
        "address": "491 E. Empire St.",
        "category": "City Park / General Recreation",
        "amenities": [
            "Parking",
            "Public art",
            "Public Art Installation"
        ]
    },
    {
        "name": "Reed & Grant Sports Park",
        "city": "Santa Clara",
        "region": "South Bay",
        "lat": 37.3583,
        "lng": -121.94543,
        "address": "750 Reed St., Santa Clara, CA 95050",
        "category": "Children's / Playground Park",
        "amenities": [
            "Parking",
            "Picnic area",
            "Playground all ages"
        ]
    },
    {
        "name": "Everett Alvarez Jr. Park",
        "city": "Santa Clara",
        "region": "South Bay",
        "lat": 37.3334,
        "lng": -121.9566,
        "address": "2280 Rosita Ave., Santa Clara, CA 95050",
        "category": "Children's / Playground Park",
        "amenities": [
            "Basketball court",
            "Parking",
            "Picnic area",
            "Playground all ages"
        ]
    },
    {
        "name": "Tamien Park Phase II",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.3144440328834,
        "lng": -121.8844734792153,
        "address": "1167 Lick Ave",
        "category": "Children's / Playground Park",
        "amenities": [
            "Amphitheatre",
            "Basketball court",
            "Drinking fountain",
            "Futsal",
            "Game tables",
            "Outdoor gym",
            "Parking",
            "Ping pong table"
        ]
    },
    {
        "name": "Tamien Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.31454045812703,
        "lng": -121.8847837369181,
        "address": "1167 Lick Ave",
        "category": "Children's / Playground Park",
        "amenities": [
            "Amphitheatre",
            "Basketball court",
            "Drinking fountain",
            "Futsal",
            "Game tables",
            "Outdoor gym",
            "Parking",
            "Ping pong table"
        ]
    },
    {
        "name": "Rancho del Pueblo Golf Course",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.34629523679136,
        "lng": -121.8534744399371,
        "address": "1649 Hermocilla Wy.",
        "category": "City Park / General Recreation",
        "amenities": [
            "Parking"
        ]
    },
    {
        "name": "Erikson Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.26263020970931,
        "lng": -121.8655700214675,
        "address": "Oyster Bay Dr. & Fell Ave.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Playground 2-5",
            "Water play feature",
            "Picnic Area"
        ]
    },
    {
        "name": "Windmill Springs Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.30835215822161,
        "lng": -121.8244047950657,
        "address": "Umbarger Rd. & Baysmill Ct.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Playground 5-12",
            "Soccer field",
            "Picnic Area"
        ]
    },
    {
        "name": "Steve Carli Park",
        "city": "Santa Clara",
        "region": "South Bay",
        "lat": 37.34,
        "lng": -121.966,
        "address": "1045 Los Padres Blvd., Santa Clara, CA 95050",
        "category": "Children's / Playground Park",
        "amenities": [
            "Basketball court",
            "Picnic area",
            "Playground all ages"
        ]
    },
    {
        "name": "Skate Park",
        "city": "Santa Clara",
        "region": "South Bay",
        "lat": 37.359,
        "lng": -121.96955,
        "address": "2450 Cabrillo Ave., Santa Clara, CA 95051",
        "category": "City Park / General Recreation",
        "amenities": [
            "Skate park"
        ]
    },
    {
        "name": "River Glen Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.30173935035496,
        "lng": -121.8875546359325,
        "address": "1600 Parkside Ave",
        "category": "Children's / Playground Park",
        "amenities": [
            "Baseball field",
            "Basketball court",
            "Game tables",
            "Horseshoe court",
            "Parcourse",
            "Pickleball",
            "Playground 2-5",
            "Playground 5-12"
        ]
    },
    {
        "name": "Del Monte Dog Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.32043121046162,
        "lng": -121.9038106928052,
        "address": "830 Auzerais Avenue",
        "category": "City Park / General Recreation",
        "amenities": [
            "Drinking Fountain"
        ]
    },
    {
        "name": "Calabazas Branch Library",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.30241458310119,
        "lng": -122.0234811809372,
        "address": "1230 S Blaney Ave",
        "category": "City Park / General Recreation",
        "amenities": [
            "Parking"
        ]
    },
    {
        "name": "Edenvale Garden Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.26444243891828,
        "lng": -121.8208267404567,
        "address": "4985 Edenvale Ave",
        "category": "Children's / Playground Park",
        "amenities": [
            "Amphitheatre",
            "Basketball court",
            "Other notes",
            "Parking",
            "Pickleball",
            "Playground 2-5",
            "Tennis court",
            "Volleyball court"
        ]
    },
    {
        "name": "Live Oak Park",
        "city": "Santa Clara",
        "region": "South Bay",
        "lat": 37.39656,
        "lng": -121.94743,
        "address": "641 Moreland Way, Santa Clara, CA 95054",
        "category": "Children's / Playground Park",
        "amenities": [
            "Parking",
            "Picnic area",
            "Playground all ages"
        ]
    },
    {
        "name": "Alviso Library & Community Center",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.42475063631844,
        "lng": -121.9691780479748,
        "address": "5050 N 1st St",
        "category": "Community / Recreation Facility",
        "amenities": [
            "Drinking fountain"
        ]
    },
    {
        "name": "John Mise Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.31680419053551,
        "lng": -121.9897698566196,
        "address": "560 Park Meadow Dr",
        "category": "Children's / Playground Park",
        "amenities": [
            "Basketball court",
            "Pickleball",
            "Playground 5-12",
            "Soccer field",
            "Softball field",
            "Drinking Fountain",
            "Parking",
            "Pickle Ball"
        ]
    },
    {
        "name": "Raleigh Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.24229665231665,
        "lng": -121.7947234412924,
        "address": "Raleigh Rd.",
        "category": "Sports / Athletic Facility",
        "amenities": [
            "Basketball court",
            "Horseshoe court",
            "Parcourse",
            "Tennis court",
            "Volleyball court",
            "Drinking Fountain",
            "Picnic Area"
        ]
    },
    {
        "name": "Meadowfair Community Center",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.31673326293205,
        "lng": -121.8201948938606,
        "address": "2696 S King Rd",
        "category": "Community / Recreation Facility",
        "amenities": [
            "Parking",
            "Playground 2-5"
        ]
    },
    {
        "name": "P.A.L. Stadium Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.34349582729424,
        "lng": -121.8484954035464,
        "address": "680 S 34th St.",
        "category": "Sports / Athletic Facility",
        "amenities": [
            "Football field",
            "Parking",
            "Track",
            "Baseball Field"
        ]
    },
    {
        "name": "Marijane Hamann Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.30410408375297,
        "lng": -121.9419702045937,
        "address": "2750 Westfield Ave",
        "category": "Children's / Playground Park",
        "amenities": [
            "Drinking fountain",
            "Playground 2-5",
            "Soccer field",
            "Softball field",
            "Tennis court",
            "Picnic Area",
            "Playground 5-12"
        ]
    },
    {
        "name": "Bascom Community Center and Library",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.30729343184159,
        "lng": -121.9311368354861,
        "address": "1000 S. Bascom Ave.",
        "category": "Community / Recreation Facility",
        "amenities": [
            "Parking"
        ]
    },
    {
        "name": "Luna Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.36106852569549,
        "lng": -121.8898477005598,
        "address": "Berryessa Rd. & Modern Ice Dr.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Drinking fountain",
            "Playground all ages",
            "Picnic Area"
        ]
    },
    {
        "name": "Parque de la Amistad",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.34799039427106,
        "lng": -121.8451576987367,
        "address": "Vollmer Wy. & McCreery Ave.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Drinking fountain",
            "Picnic area",
            "Playground 2-5",
            "Playground 5-12"
        ]
    },
    {
        "name": "Solari Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.28573723056417,
        "lng": -121.8330324848757,
        "address": "Cas Dr. & Los Arboles St.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Basketball court",
            "Drinking fountain",
            "Playground 2-5",
            "Playground 5-12",
            "Soccer field",
            "Softball field",
            "Tennis court",
            "Parking"
        ]
    },
    {
        "name": "Winchester Orchard Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.31860057105907,
        "lng": -121.9542448858645,
        "address": "San Jose park",
        "category": "Children's / Playground Park",
        "amenities": [
            "Basketball court",
            "Bocce ball court",
            "Dog park",
            "Picnic area",
            "Playground 2-5",
            "Playground 5-12"
        ]
    },
    {
        "name": "Tsugio Fujimoto Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.27829485435892,
        "lng": -121.8236272280319,
        "address": "Senter Rd and Serenade Way",
        "category": "City Park / General Recreation",
        "amenities": [
            "Picnic area",
            "Outdoor Gym"
        ]
    },
    {
        "name": "Fuller Avenue Park - Joint Use",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.31802442597734,
        "lng": -121.8936362761129,
        "address": "Fuller Avenue",
        "category": "City Park / General Recreation",
        "amenities": [
            "Bocce ball court",
            "Horseshoe court",
            "Game Tables"
        ]
    },
    {
        "name": "Selma Olinder Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.33495616248879,
        "lng": -121.8666255767267,
        "address": "848 E. Williams St.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Basketball court",
            "Drinking fountain",
            "Other notes",
            "Parking",
            "Playground 2-5",
            "Sand play area",
            "Soccer field",
            "Tennis court"
        ]
    },
    {
        "name": "Commodore Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.37698994530702,
        "lng": -121.8624125007572,
        "address": "N. Jackson Ave. & Commodore Dr.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Outdoor gym",
            "Parking",
            "Playground 2-5",
            "Playground 5-12",
            "Picnic Area"
        ]
    },
    {
        "name": "Overfelt Gardens",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.36440498847674,
        "lng": -121.8556041112314,
        "address": "2145 McKee Rd",
        "category": "City Park / General Recreation",
        "amenities": [
            "Decorative Fountain",
            "Drinking Fountain",
            "Ornamental Gardens",
            "Parking",
            "Picnic Area",
            "Public Art Installation",
            "Waterbody"
        ]
    },
    {
        "name": "Stonegate Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.30780502849326,
        "lng": -121.8384371533686,
        "address": "Gassmann Dr.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Playground 2-5",
            "Playground 5-12",
            "Sand play area",
            "Skate park",
            "Drinking Fountain",
            "Picnic Area"
        ]
    },
    {
        "name": "Berryessa Branch Library",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.39386242233833,
        "lng": -121.8411524906141,
        "address": "3311 Noble Ave",
        "category": "City Park / General Recreation",
        "amenities": [
            "Parking"
        ]
    },
    {
        "name": "Jesse Frey Community Garden",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.30982047613384,
        "lng": -121.8860491425182,
        "address": "W Alma Ave and Belmont Way",
        "category": "City Park / General Recreation",
        "amenities": [
            "Parking"
        ]
    },
    {
        "name": "Guadalupe Oak Grove Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.23680097318899,
        "lng": -121.8785358169774,
        "address": "Thorntree Dr. and Starwood Dr.",
        "category": "City Park / General Recreation",
        "amenities": [
            "Drinking fountain",
            "Parking",
            "Vista Point"
        ]
    },
    {
        "name": "Guadalupe Gardens - Courtyard Garden",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.34299824715347,
        "lng": -121.9079639393755,
        "address": "Walnut St. & Seymour St.",
        "category": "City Park / General Recreation",
        "amenities": [
            "Ornamental Gardens"
        ]
    },
    {
        "name": "Gregory Tot Lot",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.31888040693195,
        "lng": -121.9015170730811,
        "address": "Gregory St. & Helen St.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Playground 2-5"
        ]
    },
    {
        "name": "Tully Community Ballfields",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.31074141862126,
        "lng": -121.8420621123183,
        "address": "880 Tully Rd",
        "category": "Sports / Athletic Facility",
        "amenities": [
            "Dog park",
            "Parking",
            "Picnic area",
            "Baseball Field",
            "Softball Field"
        ]
    },
    {
        "name": "Alviso Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.42510748614842,
        "lng": -121.9682288280527,
        "address": "Wilson Way & Grand blvd",
        "category": "Children's / Playground Park",
        "amenities": [
            "Other notes",
            "Playground 2-5",
            "Playground 5-12",
            "Soccer field",
            "Softball field",
            "Swimming pool",
            "Drinking Fountain",
            "Other (see notes)"
        ]
    },
    {
        "name": "Mt. Pleasant Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.3562416041351,
        "lng": -121.8098708784164,
        "address": "Park Pleasant Cir. & Aramis Dr.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Drinking fountain",
            "Playground 2-5",
            "Sand play area",
            "Picnic Area"
        ]
    },
    {
        "name": "Guadalupe Gardens - Heritage Rose Garden",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.34406811651044,
        "lng": -121.9074992852793,
        "address": "W Taylor St. & Spring St.",
        "category": "City Park / General Recreation",
        "amenities": [
            "Ornamental Gardens"
        ]
    },
    {
        "name": "Peralta Adobe",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.33639728426429,
        "lng": -121.8946898059702,
        "address": "180 W St. John",
        "category": "City Park / General Recreation",
        "amenities": [
            "Amphitheatre",
            "Archaeological site",
            "Picnic area",
            "Amphitheatre / Stage"
        ]
    },
    {
        "name": "Welch Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.32575181493593,
        "lng": -121.8243905566551,
        "address": "1935 Clarice Dr",
        "category": "Children's / Playground Park",
        "amenities": [
            "Dog park",
            "Playground 2-5",
            "Playground 5-12",
            "Softball field",
            "Drinking Fountain",
            "Picnic Area"
        ]
    },
    {
        "name": "Guadalupe Yard - Asbury",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.34388621648781,
        "lng": -121.9114889250005,
        "address": "Coleman Ave. & Asbury St.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Amphitheatre",
            "Dog park",
            "Gateway arbor monument",
            "Playground all ages",
            "Public art",
            "Sand play area",
            "Water play feature",
            "Amphitheatre / Stage"
        ]
    },
    {
        "name": "Almaden Community Center and Library",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.22139252576398,
        "lng": -121.8693723571925,
        "address": "6445 Camden Ave.",
        "category": "Community / Recreation Facility",
        "amenities": [
            "Drinking fountain",
            "Parking"
        ]
    },
    {
        "name": "O'Connor Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.32076589948314,
        "lng": -121.9125102460333,
        "address": "Race St. & Auzerais Ave.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Drinking fountain",
            "Game tables",
            "Parcourse",
            "Playground 2-5",
            "Playground 5-12"
        ]
    },
    {
        "name": "Pearl Ave Branch Library",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.26795855267924,
        "lng": -121.8665289137337,
        "address": "4270 Pearl Ave.",
        "category": "City Park / General Recreation",
        "amenities": [
            "Parking"
        ]
    },
    {
        "name": "Meadow Park",
        "city": "Santa Clara",
        "region": "South Bay",
        "lat": 37.38056,
        "lng": -121.97098,
        "address": "3355 Octavius Dr., Santa Clara, CA 95054",
        "category": "Children's / Playground Park",
        "amenities": [
            "Outdoor gym",
            "Picnic area",
            "Playground all ages"
        ]
    },
    {
        "name": "Thomas Barrett Park",
        "city": "Santa Clara",
        "region": "South Bay",
        "lat": 37.32683,
        "lng": -121.9542,
        "address": "1885 Worthington Circle, Santa Clara, CA 95050",
        "category": "Children's / Playground Park",
        "amenities": [
            "Picnic area",
            "Playground all ages"
        ]
    },
    {
        "name": "Jacinto Siquig Northside Community Center",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.34720013324235,
        "lng": -121.8914047846909,
        "address": "488 N 6th St.",
        "category": "Community / Recreation Facility",
        "amenities": [
            "Parking"
        ]
    },
    {
        "name": "Meadows Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.27164179063628,
        "lng": -121.8523247630986,
        "address": "Bluefield Dr. & Edelweiss Dr.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Drinking fountain",
            "Playground 2-5",
            "Playground 5-12",
            "Water play feature",
            "Picnic Area"
        ]
    },
    {
        "name": "Capitol Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.35150693896588,
        "lng": -121.8327316558681,
        "address": "800 Peter Pan Ave",
        "category": "Children's / Playground Park",
        "amenities": [
            "Basketball court",
            "Futsal",
            "Playground 2-5",
            "Playground 5-12",
            "Sand play area",
            "Soccer field",
            "Softball field",
            "Volleyball court"
        ]
    },
    {
        "name": "Coy Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.25602412646671,
        "lng": -121.8243519864175,
        "address": "Coy Dr. & Sigrid Wy.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Drinking fountain",
            "Outdoor gym",
            "Playground 2-5",
            "Playground 5-12",
            "Picnic Area"
        ]
    },
    {
        "name": "Rincon South Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.36108550685108,
        "lng": -121.9065736987997,
        "address": "85 E Rosemary Street",
        "category": "Children's / Playground Park",
        "amenities": [
            "Basketball court",
            "Bike rack",
            "Drinking fountain",
            "Picnic area",
            "Playground 2-5",
            "Playground 5-12"
        ]
    },
    {
        "name": "Comanche Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.24007408367903,
        "lng": -121.8354234203283,
        "address": "Shawnee Ln. & Comanche Dr.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Drinking fountain",
            "Playground 2-5",
            "Playground 5-12",
            "Picnic Area"
        ]
    },
    {
        "name": "Central Park",
        "city": "Santa Clara",
        "region": "South Bay",
        "lat": 37.34223,
        "lng": -121.9753,
        "address": "909 Kiely Blvd., Santa Clara, CA 95051",
        "category": "Children's / Playground Park",
        "amenities": [
            "Basketball court",
            "Outdoor gym",
            "Parking",
            "Pickleball",
            "Picnic area",
            "Playground all ages",
            "Tennis court"
        ]
    },
    {
        "name": "Raymond G. Gamma Dog Park",
        "city": "Santa Clara",
        "region": "South Bay",
        "lat": 37.35862,
        "lng": -121.94708,
        "address": "888 Reed St., Santa Clara, CA 95050",
        "category": "Dog Park",
        "amenities": [
            "Dog park",
            "Parking"
        ]
    },
    {
        "name": "Pfeiffer Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.22400745652725,
        "lng": -121.853766848945,
        "address": "Pfeiffer Ranch Dr. & Boulder Mountain Wy.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Drinking fountain",
            "Playground all ages",
            "Picnic Area"
        ]
    },
    {
        "name": "Metcalf Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.23384924671917,
        "lng": -121.7612930414262,
        "address": "Forsm Rd. & Forsum Ct.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Basketball court",
            "Drinking fountain",
            "Playground all ages",
            "Volleyball court",
            "Picnic Area"
        ]
    },
    {
        "name": "O'Donnell's Gardens Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.3307121435728,
        "lng": -121.8797643223164,
        "address": "517 S 6th St",
        "category": "Children's / Playground Park",
        "amenities": [
            "Playground 2-5",
            "Water play feature"
        ]
    },
    {
        "name": "Brooktree Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.39522410887275,
        "lng": -121.8802344429469,
        "address": "2269 Hostetter Rd",
        "category": "Children's / Playground Park",
        "amenities": [
            "Drinking fountain",
            "Picnic area",
            "Playground 2-5",
            "Playground 5-12",
            "Soccer field"
        ]
    },
    {
        "name": "Guadalupe River Park and Trail",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.32732115254534,
        "lng": -121.8912730507429,
        "address": "298 W San Carlos St",
        "category": "Trail / Greenway",
        "amenities": [
            "Gateway Arbor / Monument"
        ]
    },
    {
        "name": "Almaden Lake Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.23940359553386,
        "lng": -121.8722252031666,
        "address": "1661 Almaden Expy",
        "category": "Children's / Playground Park",
        "amenities": [
            "Amphitheatre",
            "Beach",
            "Boat dock",
            "Playground 5-12",
            "Vista point",
            "Volleyball court",
            "Waterbody",
            "Amphitheatre / Stage"
        ]
    },
    {
        "name": "Hacienda Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.35555535179961,
        "lng": -121.8698149994482,
        "address": "End of West Court",
        "category": "Children's / Playground Park",
        "amenities": [
            "Drinking fountain",
            "Picnic area",
            "Playground 2-5"
        ]
    },
    {
        "name": "Groesbeck Hill Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.33646019595242,
        "lng": -121.7789758447568,
        "address": "2646 Klein Rd",
        "category": "Children's / Playground Park",
        "amenities": [
            "Basketball court",
            "Pickleball",
            "Playground 2-5",
            "Public art",
            "Tee-ball",
            "Tennis court",
            "Vista point",
            "Volleyball court"
        ]
    },
    {
        "name": "Warburton Park & Aquatic Center",
        "city": "Santa Clara",
        "region": "South Bay",
        "lat": 37.35672,
        "lng": -121.9642,
        "address": "2250 Royal Drive, Santa Clara, CA 95050",
        "category": "Children's / Playground Park",
        "amenities": [
            "Basketball court",
            "Picnic area",
            "Playground all ages"
        ]
    },
    {
        "name": "Evergreen Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.29768718413388,
        "lng": -121.7679856117307,
        "address": "4860 San Felipe Rd",
        "category": "Children's / Playground Park",
        "amenities": [
            "Playground 5-12",
            "Drinking Fountain",
            "Picnic Area"
        ]
    },
    {
        "name": "Canyon Creek Park (undeveloped)",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.29110317496587,
        "lng": -121.7686930137343,
        "address": "Larkspur Canyon Dr/Stoney Creek Pl",
        "category": "Children's / Playground Park",
        "amenities": [
            "Drinking fountain",
            "Playground all ages",
            "Public art",
            "Vista point",
            "Picnic Area",
            "Public Art Installation"
        ]
    },
    {
        "name": "Guadalupe Gardens - Historic Orchard",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.34320510250028,
        "lng": -121.9063027428801,
        "address": "Spring St. & Hobson St.",
        "category": "City Park / General Recreation",
        "amenities": [
            "Ornamental Gardens"
        ]
    },
    {
        "name": "Gran Paradiso Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.3900107770359,
        "lng": -121.891020147785,
        "address": "McKay Dr and Avenida Elisa",
        "category": "Children's / Playground Park",
        "amenities": [
            "Basketball court",
            "Playground 5-12",
            "Picnic Area"
        ]
    },
    {
        "name": "Larry J. Marsalli Park",
        "city": "Santa Clara",
        "region": "South Bay",
        "lat": 37.3548,
        "lng": -121.9446,
        "address": "1425 Lafayette St., Santa Clara, CA 95050",
        "category": "Dog Park",
        "amenities": [
            "Dog park",
            "Parking",
            "Picnic area",
            "Playground all ages"
        ]
    },
    {
        "name": "Cataldi Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.40180721141277,
        "lng": -121.870207455765,
        "address": "1765 Bethany Av",
        "category": "Children's / Playground Park",
        "amenities": [
            "Basketball court",
            "Handball court",
            "Other notes",
            "Outdoor gym",
            "Parcourse",
            "Pickleball",
            "Playground all ages",
            "Public art"
        ]
    },
    {
        "name": "Sheppard Middle School Track & Field",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.3740346154126,
        "lng": -121.8413208645474,
        "address": "480 Rough and Ready Road",
        "category": "School / Educational Facility",
        "amenities": [
            "Parking",
            "Soccer field",
            "Track"
        ]
    },
    {
        "name": "Los Gatos Creek Trail - Reach 4a",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.32077181786221,
        "lng": -121.9032930063509,
        "address": "Auzerais to Lonus St",
        "category": "Trail / Greenway",
        "amenities": [
            "Parcourse"
        ]
    },
    {
        "name": "Shady Oaks Open Space",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.26096660198426,
        "lng": -121.7930895634275,
        "address": "Coyote Rd. & Crossless Dr.",
        "category": "Open Space / Natural Area",
        "amenities": [
            "Basketball court",
            "Drinking fountain",
            "Parcourse",
            "Playground all ages",
            "Picnic Area"
        ]
    },
    {
        "name": "Bellevue Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.31181955109258,
        "lng": -121.8729163779526,
        "address": "50 Bellevue Ave",
        "category": "Children's / Playground Park",
        "amenities": [
            "Drinking fountain",
            "Playground 5-12",
            "Basketball Court",
            "Picnic Area"
        ]
    },
    {
        "name": "Parkview II Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.26859006151633,
        "lng": -121.8444876768068,
        "address": "Sposito Cir.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Playground 2-5",
            "Playground 5-12",
            "Parcourse"
        ]
    },
    {
        "name": "Edenvale Branch Library",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.26803643620872,
        "lng": -121.8208304890617,
        "address": "101 Branham Ln. E",
        "category": "City Park / General Recreation",
        "amenities": [
            "Drinking fountain"
        ]
    },
    {
        "name": "Madden Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.3617322590105,
        "lng": -121.8446542078982,
        "address": "2348 Madden Ave",
        "category": "Children's / Playground Park",
        "amenities": [
            "Drinking fountain",
            "Other notes",
            "Picnic area",
            "Playground all ages",
            "Other (see notes)"
        ]
    },
    {
        "name": "Newhall Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.34637536011296,
        "lng": -121.9249989168502,
        "address": "997 Newhall St",
        "category": "Children's / Playground Park",
        "amenities": [
            "Playground 5-12",
            "Picnic Area"
        ]
    },
    {
        "name": "Hummingbird Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.31469909802757,
        "lng": -121.8977592606329,
        "address": "Bird Ave. & Fisk Ave.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Game tables",
            "Playground 2-5"
        ]
    },
    {
        "name": "Miner Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.24751615637701,
        "lng": -121.8187761442071,
        "address": "Lean Ave. & Copco Ln.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Drinking fountain",
            "Playground 5-12",
            "Parcourse"
        ]
    },
    {
        "name": "Lake Cunningham Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.33561493014485,
        "lng": -121.8080452153555,
        "address": "2305 S. White Rd.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Amphitheatre",
            "BMX bike course",
            "Boat dock",
            "Ornamental gardens",
            "Playground all ages",
            "Skate park",
            "Waterbody",
            "Amphitheatre / Stage"
        ]
    },
    {
        "name": "Esther Medina Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.34820696888902,
        "lng": -121.8593535736,
        "address": "S 31st St",
        "category": "Children's / Playground Park",
        "amenities": [
            "Dog park",
            "Outdoor gym",
            "Picnic area",
            "Playground 2-5",
            "Playground all ages",
            "Drinking Fountain"
        ]
    },
    {
        "name": "Carrabelle Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.21170299030355,
        "lng": -121.8355358952485,
        "address": "Camden Ave. & Villagewood Wy.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Drinking fountain",
            "Playground all ages",
            "Water play feature",
            "Picnic Area"
        ]
    },
    {
        "name": "Parque de los Pobladores",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.3279428848269,
        "lng": -121.8845746832314,
        "address": "504 S Market St",
        "category": "City Park / General Recreation",
        "amenities": [
            "Public Art Installation"
        ]
    },
    {
        "name": "2330 Calle De Luna",
        "city": "Santa Clara",
        "region": "South Bay",
        "lat": 37.412,
        "lng": -121.96,
        "address": "2330 Calle De Luna, Santa Clara, CA 95054",
        "category": "Dog Park",
        "amenities": [
            "Dog park",
            "Playground all ages"
        ]
    },
    {
        "name": "Aborn Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.31494464236952,
        "lng": -121.797257983042,
        "address": "Pentland Way and Renfield Way",
        "category": "Children's / Playground Park",
        "amenities": [
            "Playground 2-5",
            "Playground 5-12",
            "Drinking Fountain"
        ]
    },
    {
        "name": "Brenda Lopez Memorial Plaza",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.32182075233963,
        "lng": -121.8811176345897,
        "address": "Sherman St. & Edwards Ave.",
        "category": "Memorial / Cemetery",
        "amenities": [
            "Picnic Area"
        ]
    },
    {
        "name": "Chris Hotts Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.24525207991865,
        "lng": -121.8753977649136,
        "address": "Almaden Expy. & Via Monte Dr.",
        "category": "Children's / Playground Park",
        "amenities": [
            "Playground 2-5",
            "Picnic Area"
        ]
    },
    {
        "name": "San Tomas Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.279470638947,
        "lng": -121.9753075657867,
        "address": "4093 Valerie Dr",
        "category": "Children's / Playground Park",
        "amenities": [
            "Playground 2-5",
            "Playground 5-12",
            "Water play feature",
            "Basketball Court",
            "Picnic Area"
        ]
    },
    {
        "name": "Alviso Park - Joint Use",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.42456919466152,
        "lng": -121.9680569270739,
        "address": "5030 North 1st Street",
        "category": "School / Educational Facility",
        "amenities": [
            "Other notes",
            "Playground 2-5",
            "Playground 5-12",
            "Soccer field",
            "Softball field",
            "Swimming pool",
            "Drinking Fountain",
            "Other (see notes)"
        ]
    },
    {
        "name": "John P. McEnery Park",
        "city": "San Jose",
        "region": "South Bay",
        "lat": 37.33104129739969,
        "lng": -121.8952399028357,
        "address": "W San Fernando St. & Hwy 87",
        "category": "Children's / Playground Park",
        "amenities": [
            "Archaeological site",
            "Playground 2-5",
            "Playground 5-12",
            "Public art",
            "Picnic Area",
            "Public Art Installation",
            "Water Play Feature"
        ]
    }
];
    function normalizeAmenityLabel(value) {
      if (value === null || value === undefined) {
        return "";
      }

      const normalized = String(value)
        .replace(/Other\s*\(see notes\)/gi, "")
        .replace(/Other notes/gi, "")
        .replace(/Playground\s+2-5/gi, "Playground ages 2-5")
        .replace(/Playground\s+5-12/gi, "Playground ages 5-12")
        .replace(/Pickle\s+ball/gi, "Pickleball")
        .replace(/Gateway arbor\s*\/\s*monument/gi, "Gateway arbor monument")
        // one label for one thing: "Amphitheatre / stage" is the amphitheatre filter too
        .replace(/Amphitheatre\s*\/\s*stage/gi, "Amphitheatre")
        .replace(/Public art installation/gi, "Public art")
        .replace(/\s+/g, " ")
        .replace(/[\s,;]+$/g, "")
        .trim();

      if (!normalized) {
        return "";
      }

      const sentence = normalized.toLowerCase();
      // sentence case, but an abbreviation stays in capitals
      return (sentence.charAt(0).toUpperCase() + sentence.slice(1)).replace(/\bbmx\b/gi, "BMX");
    }

    function normalizeAmenityList(amenities) {
      const normalized = [];
      const seen = new Set();

      (Array.isArray(amenities) ? amenities : []).forEach((amenity) => {
        const value = normalizeAmenityLabel(amenity);
        if (!value || /^(?:Other|Other notes)$/i.test(value)) {
          return;
        }

        const key = normalizeAmenityKey(value);
        if (!seen.has(key)) {
          seen.add(key);
          normalized.push(value);
        }
      });

      return normalized;
    }

    function normalizeAmenityKey(value) {
      return String(value || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/pickle\s+ball/g, "pickleball")
        .replace(/\b(parks|courts|fields|fountains|areas|tables|features|installations|restrooms)\b/g, function (word) {
          return {
            parks: "park",
            courts: "court",
            fields: "field",
            fountains: "fountain",
            areas: "area",
            tables: "table",
            features: "feature",
            installations: "installation",
            restrooms: "restroom"
          }[word];
        })
        // letters and digits of every script stay, so a search in Chinese, Korean or
        // Russian is not wiped to nothing (which made every park "match")
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim();
    }

    const parkIdentityCounts = new Map();
    const parkIds = new Set();
    // The parks kept in the admin (/parks.json, loaded by park-data.js) when there are any;
    // the built-in parks above otherwise.
    const parkSource = Array.isArray(window.bayAreaParkList) && window.bayAreaParkList.length ? window.bayAreaParkList : realParks;
    const sanitizedParks = parkSource.map(function (park) {
      const identity = JSON.stringify([
        park.name || "",
        park.city || "",
        park.address || "",
        park.lat,
        park.lng
      ]);
      const occurrence = (parkIdentityCounts.get(identity) || 0) + 1;
      parkIdentityCounts.set(identity, occurrence);
      let hash = 2166136261;
      for (let index = 0; index < identity.length; index += 1) {
        hash = Math.imul(hash ^ identity.charCodeAt(index), 16777619);
      }
      const baseId = `park-${(hash >>> 0).toString(36)}`;
      let id = occurrence === 1 ? baseId : `${baseId}-${occurrence}`;
      let suffix = occurrence;
      while (parkIds.has(id)) {
        suffix += 1;
        id = `${baseId}-${suffix}`;
      }
      parkIds.add(id);
      return Object.assign({}, park, {
        id,
        amenities: normalizeAmenityList(park.amenities),
        category: (park.category || "Community park").replace(/\s+/g, " ").trim()
      });
    });

    window.bayAreaParks = sanitizedParks;
    // The site's own tree mark (the same shape as the map pins), not an emoji.
    function treeGlyph() {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("focusable", "false");
      path.setAttribute("d", "M12 2.5 7 9h2l-4 5h5v6h4v-6h5l-4-5h2L12 2.5Z");
      path.setAttribute("fill", "currentColor");
      svg.append(path);
      return svg;
    }

    // A line icon from the page's own set (the <symbol>s at the top of index.html).
    function lineIcon(name) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
      svg.setAttribute("aria-hidden", "true");
      svg.setAttribute("focusable", "false");
      use.setAttribute("href", `#i-${name}`);
      svg.append(use);
      return svg;
    }

    // Whole sports words only: not "Parking" or "Dog park".
    const sportsFacilitiesOf = (amenities) => amenities.filter((amenity) => /\b(?:field|court|track|pool|skate park)\b/i.test(amenity));

    const PAGE_SIZE = 20;
    const phoneLayout = () => window.matchMedia("(max-width: 720px)").matches;
    const wideLayout = () => window.matchMedia("(min-width: 1025px)").matches;
    const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const plural = (count, word, many) => `${count.toLocaleString("en-US")} ${count === 1 ? word : (many || `${word}s`)}`;

    const TYPE_ICONS = {
      "Children's / Playground Park": "play",
      "City Park / General Recreation": "park",
      "Community / Recreation Facility": "community",
      "Dog Park": "dog",
      "Trail / Greenway": "trail",
      "Sports / Athletic Facility": "ball",
      "School / Educational Facility": "school",
      "Open Space / Natural Area": "open",
      "Memorial / Cemetery": "memorial"
    };
    // His most common amenities as quick filters; "Playground" means any playground.
    const QUICK_FILTERS = [
      ["Playground", "play"],
      ["Picnic area", "picnic"],
      ["Drinking fountain", "drop"],
      ["Parking", "parking"],
      ["Basketball court", "ball"],
      ["Soccer field", "soccer"],
      ["Dog park", "dog"],
      ["Outdoor gym", "gym"],
      ["Pickleball", "pickleball"],
      ["Tennis court", "tennis"],
      ["Water play feature", "water"]
    ];
    const ANY_PLAYGROUND = normalizeAmenityKey("Playground");

    const parkAmenityKeys = new Map(sanitizedParks.map((park) => [park.id, park.amenities.map(normalizeAmenityKey)]));
    const amenityLabels = new Map();
    const amenityCounts = new Map();
    sanitizedParks.forEach((park) => {
      park.amenities.forEach((amenity) => {
        const key = normalizeAmenityKey(amenity);
        if (!amenityLabels.has(key)) amenityLabels.set(key, amenity);
        amenityCounts.set(key, (amenityCounts.get(key) || 0) + 1);
      });
    });

    function parkHasAmenity(park, term) {
      const keys = parkAmenityKeys.get(park.id) || [];
      return keys.includes(term) || (term === ANY_PLAYGROUND && keys.some((key) => key.startsWith(ANY_PLAYGROUND)));
    }
    function amenityLabelOf(term) {
      return term === ANY_PLAYGROUND ? "Any playground" : (amenityLabels.get(term) || term);
    }
    function countParksWith(term) {
      return sanitizedParks.filter((park) => parkHasAmenity(park, term)).length;
    }

    // A small OpenStreetMap picture around the park (the wireframe's card image), made of the
    // map's own tiles: the park sits in the middle whatever size the box is drawn at.
    function mapThumbnail(lat, lng, zoom) {
      const box = document.createElement("span");
      const tiles = document.createElement("span");
      box.className = "map-thumb";
      tiles.className = "map-thumb-tiles";
      const scale = 256 * Math.pow(2, zoom);
      const sin = Math.sin((lat * Math.PI) / 180);
      const x = ((lng + 180) / 360) * scale;
      const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale;
      const halfWidth = 220;
      const halfHeight = 170;
      for (let tileX = Math.floor((x - halfWidth) / 256); tileX <= Math.floor((x + halfWidth) / 256); tileX += 1) {
        for (let tileY = Math.floor((y - halfHeight) / 256); tileY <= Math.floor((y + halfHeight) / 256); tileY += 1) {
          const image = document.createElement("img");
          image.alt = "";
          image.width = 256;
          image.height = 256;
          image.loading = "lazy";
          image.decoding = "async";
          image.src = `https://tile.openstreetmap.org/${zoom}/${tileX}/${tileY}.png`;
          image.style.left = `calc(50% + ${Math.round(tileX * 256 - x)}px)`;
          image.style.top = `calc(50% + ${Math.round(tileY * 256 - y)}px)`;
          tiles.append(image);
        }
      }
      const pin = document.createElement("span");
      pin.className = "map-thumb-pin";
      box.append(tiles, pin);
      return box;
    }

    // First three amenities with commas, then "+N more" (never a split name).
    function amenitySummary(amenities) {
      if (!amenities.length) return "No amenities listed";
      const shown = amenities.slice(0, 3).join(", ");
      return amenities.length > 3 ? `${shown}, +${amenities.length - 3} more` : shown;
    }

    function placeLine(element, park, extra) {
      const city = document.createElement("strong");
      const rest = document.createElement("span");
      city.textContent = park.city;
      rest.textContent = `· ${park.region || "Bay Area"}${extra ? ` · ${extra}` : ""}`;
      element.replaceChildren(city, rest);
    }

    function createParkCard(park) {
      const title = park.name;
      const city = park.city;
      const region = park.region || "Bay Area";
      const address = park.address || `${city} park`;
      const amenities = Array.isArray(park.amenities) ? park.amenities : [];
      const sportsFacilities = sportsFacilitiesOf(amenities);
      const card = document.createElement("a");
      const media = document.createElement("span");
      const typeLabel = document.createElement("span");
      const credit = document.createElement("span");
      const cardTop = document.createElement("span");
      const body = document.createElement("span");
      const titleRow = document.createElement("span");
      const heading = document.createElement("h2");
      const amenityCount = document.createElement("span");
      const location = document.createElement("span");
      const summary = document.createElement("span");

      card.className = "park-card";
      card.href = "#park-map";
      card.dataset.parkId = park.id;
      card.dataset.lat = String(park.lat);
      card.dataset.lng = String(park.lng);
      card.dataset.city = city;
      card.dataset.address = address;
      card.dataset.website = park.website || "";
      card.dataset.amenities = JSON.stringify(amenities);
      if (sportsFacilities.length > 0) {
        card.dataset.sports = sportsFacilities.join(", ");
      }
      card.dataset.search = [
        title,
        city,
        region,
        address,
        park.category || "park",
        ...amenities
      ].join(" ").toLowerCase();

      media.className = "card-media";
      media.setAttribute("aria-hidden", "true");
      typeLabel.className = "card-type";
      typeLabel.textContent = park.category || "Community park";
      credit.className = "map-credit";
      credit.textContent = "\u00A9 OpenStreetMap";
      // the recommended badge goes here, on the image
      cardTop.className = "card-top";
      // the map picture is drawn the first time the card is shown (see showCards)
      media.append(typeLabel, cardTop, credit);

      body.className = "card-body";
      titleRow.className = "card-title-row";
      heading.textContent = title;
      amenityCount.className = "card-count";
      amenityCount.textContent = plural(amenities.length, "amenity", "amenities");
      titleRow.append(heading, amenityCount);
      location.className = "location";
      placeLine(location, park);
      summary.className = "card-amenities";
      summary.textContent = amenitySummary(amenities);
      body.append(titleRow, location, summary);

      card.append(media, body);
      // The link is read as what it shows (no aria-label that hides the card's text),
      // followed by what it does.
      const action = document.createElement("span");
      action.className = "sr-only";
      action.textContent = "Show on the map";
      card.append(action);
      return card;
    }

    const cardsById = new Map();
    sanitizedParks.forEach((park) => cardsById.set(park.id, createParkCard(park)));
    const parksById = new Map(sanitizedParks.map((park) => [park.id, park]));
    const parkCards = parkGrid ? sanitizedParks.map((park) => cardsById.get(park.id)) : [];
    const defaultLocation = { lat: 37.7749, lng: -122.4194 };
    const parkMarkers = [];
    let parkMap;
    let markerLayer;
    let recommendedMarkerLayer;
    let focusRequest = 0;
    let defaultParkIcon;
    let recommendedParkIcon;
    let userLocation;
    let userLocationMarker;

    // ------------------------------------------------------------------ filters and list

    const filters = { query: "", type: "", city: "", area: null };
    let currentPage = 1;
    let phoneLimit = PAGE_SIZE;
    let visibleParks = [];
    let pageParks = [];
    let selectedParkId = null;
    let hoveredParkId = null;

    function filtersActive() {
      return Boolean(filters.query.trim() || filters.type || filters.city || filters.area || activeAmenityTags.size);
    }
    // the badge on the Filters buttons: one for a park type, one for a city, one per amenity
    function filterBadgeCount() {
      return (filters.type ? 1 : 0) + (filters.city ? 1 : 0) + activeAmenityTags.size;
    }

    function matchingParks() {
      const query = normalizeAmenityKey(filters.query);
      return sanitizedParks.filter((park) => {
        const card = cardsById.get(park.id);
        if (query && !normalizeAmenityKey(card.dataset.search || "").includes(query)) return false;
        if (filters.type && park.category !== filters.type) return false;
        if (filters.city && park.city !== filters.city) return false;
        for (const term of activeAmenityTags) {
          if (!parkHasAmenity(park, term)) return false;
        }
        if (filters.area && !filters.area.contains([Number(park.lat), Number(park.lng)])) return false;
        return true;
      });
    }

    // The order the sort menu names. Ties go by park name.
    function sortedParks(parks, order) {
      const compareText = (left, right) => left.localeCompare(right, undefined, { sensitivity: "base" });
      const byName = (left, right) => compareText(left.name, right.name);
      const distance = (park) => (userLocation
        ? distanceKmBetween(userLocation.lat, userLocation.lng, Number(park.lat), Number(park.lng))
        : 0);
      const compare = {
        "name-desc": (left, right) => byName(right, left),
        "city-asc": (left, right) => compareText(left.city, right.city) || byName(left, right),
        "amenities-desc": (left, right) => right.amenities.length - left.amenities.length || byName(left, right),
        "distance-asc": (left, right) => distance(left) - distance(right) || byName(left, right)
      }[order] || byName;
      return [...parks].sort(compare);
    }

    function withPhrase(term) {
      if (term === ANY_PLAYGROUND) return "a playground";
      const label = amenityLabelOf(term).toLowerCase();
      if (/^(?:parking|public art|beach)$/.test(label) || /s$/.test(label)) return label;
      return `${/^[aeiou]/.test(label) ? "an" : "a"} ${label}`;
    }

    function countText(total) {
      const parks = plural(total, "park");
      if (!filtersActive()) {
        const regions = new Set(visibleParks.map((park) => park.region).filter(Boolean));
        if (regions.size !== 1) return `${parks} across the Bay Area`;
        const region = [...regions][0];
        // "the South Bay", "the Peninsula", but "San Francisco"
        return `${parks} in ${/ Bay$|^Peninsula$/.test(region) ? "the " : ""}${region}`;
      }
      const onlyCity = filters.city && !activeAmenityTags.size && !filters.query.trim() && !filters.type && !filters.area;
      if (onlyCity) return `${parks} in ${filters.city}`;
      const onlyAmenity = activeAmenityTags.size === 1 && !filters.query.trim() && !filters.type && !filters.city && !filters.area;
      if (onlyAmenity) return `${parks} with ${withPhrase([...activeAmenityTags][0])}`;
      const onlyArea = filters.area && !activeAmenityTags.size && !filters.query.trim() && !filters.type && !filters.city;
      if (onlyArea) return `${parks} in this map area`;
      return `${parks} match your search`;
    }

    // The cards of these parks, each with its map picture. A picture is made only when its
    // card is first shown: with a thousand parks, making them all up front would ask the
    // tile server for thousands of images nobody sees.
    function showCards(parks) {
      return parks.map((park) => {
        const card = cardsById.get(park.id);
        if (!card.dataset.thumb) {
          card.dataset.thumb = "1";
          card.querySelector(".card-media").prepend(mapThumbnail(Number(park.lat), Number(park.lng), 16));
        }
        return card;
      });
    }

    function render(options) {
      if (!parkGrid) return;
      const fit = !(options && options.fit === false);
      visibleParks = sortedParks(matchingParks(), sortOrder ? sortOrder.value : "name-asc");
      const total = visibleParks.length;
      const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
      currentPage = Math.min(Math.max(1, currentPage), pageCount);
      pageParks = phoneLayout()
        ? visibleParks.slice(0, phoneLimit)
        : visibleParks.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
      parkGrid.replaceChildren(...showCards(pageParks));

      if (parkCount) parkCount.textContent = countText(total);
      if (emptyState) emptyState.style.display = total === 0 ? "flex" : "none";
      if (resultsClearButton) resultsClearButton.hidden = !filtersActive() || total === 0;
      renderPagination(total, pageCount);
      updateQuickChips();
      updateFilterBadges();
      renderAmenityTags();
      renderFilterOptions(total);

      // a park opened from its pin stays open while it still matches, on any list page
      if (selectedParkId && !visibleParks.some((park) => park.id === selectedParkId)) {
        selectPark(null);
        closeParkDetails({ keepFocus: true, replaceAddress: true });
      }
      updateParkMarkerLayers(fit);
    }

    function renderPagination(total, pageCount) {
      if (!pagination || !paginationPages || !paginationRange) return;
      pagination.hidden = total === 0 || phoneLayout();
      paginationPages.replaceChildren();
      const pageButton = (label, page, options) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `page-button${options && options.className ? ` ${options.className}` : ""}`;
        if (options && options.icon) {
          button.append(lineIcon(options.icon));
          button.setAttribute("aria-label", label);
        } else {
          button.textContent = label;
          button.setAttribute("aria-label", `Page ${page}`);
        }
        button.dataset.page = String(page);
        if (options && options.disabled) button.disabled = true;
        if (options && options.current) button.setAttribute("aria-current", "page");
        button.addEventListener("click", () => goToPage(page));
        paginationPages.append(button);
      };
      pageButton("Previous page", currentPage - 1, { icon: "left", className: "page-button--step", disabled: currentPage === 1 });
      const pages = [];
      for (let page = 1; page <= pageCount; page += 1) {
        if (pageCount <= 7 || page === 1 || page === pageCount || Math.abs(page - currentPage) <= 1) pages.push(page);
        else if (pages[pages.length - 1] !== "gap") pages.push("gap");
      }
      pages.forEach((page) => {
        if (page === "gap") {
          const gap = document.createElement("span");
          gap.className = "page-gap";
          gap.textContent = "…";
          gap.setAttribute("aria-hidden", "true");
          paginationPages.append(gap);
        } else {
          pageButton(String(page), page, { current: page === currentPage });
        }
      });
      pageButton("Next page", currentPage + 1, { icon: "right", className: "page-button--step", disabled: currentPage === pageCount });
      const first = total ? (currentPage - 1) * PAGE_SIZE + 1 : 0;
      const last = Math.min(total, currentPage * PAGE_SIZE);
      paginationRange.textContent = `${first}–${last} of ${plural(total, "park")}`;
    }

    function goToPage(page) {
      currentPage = page;
      render();
      if (sidebar) sidebar.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
      const current = paginationPages && paginationPages.querySelector(`[data-page="${currentPage}"][aria-current]`);
      if (current) current.focus({ preventScroll: true });
    }

    function sortParkCards(order) {
      if (sortOrder && sortOrder.value !== order) sortOrder.value = order;
      currentPage = 1;
      render();
    }

    function applyParkFilters(options) {
      currentPage = 1;
      phoneLimit = PAGE_SIZE;
      render(options);
      writeFiltersToAddress();
    }

    // ------------------------------------------------------------------ the address bar
    // The search, the filters and the open park live in the address, so a refresh keeps
    // them and Back closes a park instead of leaving the map.

    function addressWith(changes) {
      const url = new URL(window.location.href);
      Object.keys(changes).forEach((name) => {
        url.searchParams.delete(name);
        [].concat(changes[name] || []).forEach((value) => { if (value) url.searchParams.append(name, value); });
      });
      return url.pathname + url.search + url.hash;
    }

    function writeFiltersToAddress() {
      if (document.body.dataset.page !== "map" || !window.history.replaceState) return;
      const address = addressWith({
        q: filters.query.trim(),
        type: filters.type,
        city: filters.city,
        amenity: Array.from(activeAmenityTags)
      });
      try {
        window.history.replaceState(window.history.state, "", address);
      } catch (error) {
        // some embedded views refuse history changes; the page works without them
      }
    }

    function readFiltersFromAddress() {
      const params = new URLSearchParams(window.location.search);
      const type = params.get("type") || "";
      if (type && sanitizedParks.some((park) => park.category === type)) {
        filters.type = type;
        if (typeFilter) typeFilter.value = type;
      }
      const city = params.get("city") || "";
      if (city && sanitizedParks.some((park) => park.city === city)) filters.city = city;
      params.getAll("amenity").forEach((term) => {
        if (term && sanitizedParks.some((park) => parkHasAmenity(park, term))) activeAmenityTags.add(term);
      });
    }

    function clearAllFilters() {
      filters.query = "";
      filters.type = "";
      filters.city = "";
      filters.area = null;
      activeAmenityTags.clear();
      if (searchInput) searchInput.value = "";
      if (typeFilter) typeFilter.value = "";
      if (searchAreaButton) searchAreaButton.hidden = true;
      applyParkFilters();
    }

    function toggleAmenityFilter(term) {
      if (activeAmenityTags.has(term)) activeAmenityTags.delete(term);
      else activeAmenityTags.add(term);
      applyParkFilters();
    }

    // ------------------------------------------------------------------ quick filters (chips)

    function chipButton(className, label, count, iconName) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = className;
      if (iconName) button.append(lineIcon(iconName));
      const text = document.createElement("span");
      text.className = "chip-label";
      text.textContent = label;
      button.append(text);
      if (count !== undefined && count !== null) {
        const number = document.createElement("span");
        number.className = "chip-count";
        number.textContent = String(count);
        button.append(number);
      }
      return button;
    }

    function buildQuickChips() {
      if (!quickChips) return;
      const allChip = chipButton("chip", "All parks", sanitizedParks.length, "all");
      allChip.dataset.term = "";
      allChip.addEventListener("click", () => {
        activeAmenityTags.clear();
        applyParkFilters();
      });
      quickChips.append(allChip);
      QUICK_FILTERS.forEach(([label, iconName]) => {
        const term = normalizeAmenityKey(label);
        const count = countParksWith(term);
        if (!count) return;
        const chip = chipButton("chip", label, count, iconName);
        chip.dataset.term = term;
        chip.addEventListener("click", () => toggleAmenityFilter(term));
        quickChips.append(chip);
      });
    }

    function updateQuickChips() {
      if (!quickChips) return;
      quickChips.querySelectorAll(".chip").forEach((chip) => {
        const term = chip.dataset.term;
        const active = term ? activeAmenityTags.has(term) : activeAmenityTags.size === 0;
        chip.classList.toggle("is-active", active);
        chip.setAttribute("aria-pressed", String(active));
      });
    }

    function updateFilterBadges() {
      const count = filterBadgeCount();
      document.querySelectorAll("[data-filters-badge]").forEach((badge) => {
        badge.textContent = String(count);
        badge.hidden = count === 0;
      });
      document.querySelectorAll("[data-open-filters]").forEach((button) => {
        button.setAttribute("aria-label", count ? `Filters, ${count} on` : "Filters");
      });
    }

    // ------------------------------------------------------------------ Filters modal

    let filterOptionsBuilt = false;
    function buildFilterOptions() {
      if (filterOptionsBuilt || !typeOptions || !cityOptions || !amenityCommon || !amenitySports) return;
      filterOptionsBuilt = true;
      const typeCounts = new Map();
      sanitizedParks.forEach((park) => typeCounts.set(park.category, (typeCounts.get(park.category) || 0) + 1));
      // most parks first; the wireframe lists types with the same count Z to A
      Array.from(typeCounts.entries())
        .sort((left, right) => right[1] - left[1] || right[0].localeCompare(left[0]))
        .forEach(([type, count]) => {
          const option = chipButton("option-chip", `${type} · ${count}`, null, TYPE_ICONS[type] || "park");
          option.dataset.type = type;
          option.addEventListener("click", () => {
            filters.type = filters.type === type ? "" : type;
            if (typeFilter) typeFilter.value = filters.type;
            applyParkFilters();
          });
          typeOptions.append(option);
        });

      const cityCounts = new Map();
      sanitizedParks.forEach((park) => cityCounts.set(park.city, (cityCounts.get(park.city) || 0) + 1));
      const cityChoice = (label, city) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "city-option";
        button.setAttribute("role", "radio");
        button.dataset.city = city;
        button.textContent = label;
        button.addEventListener("click", () => {
          filters.city = city;
          applyParkFilters();
        });
        cityOptions.append(button);
      };
      cityChoice("Any city", "");
      Array.from(cityCounts.entries())
        .sort((left, right) => right[1] - left[1])
        .forEach(([city, count]) => cityChoice(`${city} · ${count}`, city));
      // arrow keys move between the city choices, as in a radio group
      cityOptions.addEventListener("keydown", (event) => {
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
        const choices = Array.from(cityOptions.querySelectorAll(".city-option"));
        const index = choices.indexOf(document.activeElement);
        if (index < 0) return;
        event.preventDefault();
        const step = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
        const next = choices[(index + step + choices.length) % choices.length];
        next.click();
        next.focus();
      });

      const amenityOption = (term, container) => {
        const option = chipButton("option-chip", amenityLabelOf(term));
        option.dataset.term = term;
        option.addEventListener("click", () => toggleAmenityFilter(term));
        container.append(option);
      };
      const byCount = Array.from(amenityCounts.entries()).sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]));
      const common = [ANY_PLAYGROUND].concat(byCount.slice(0, 7).map(([term]) => term));
      common.forEach((term) => amenityOption(term, amenityCommon));
      byCount
        .filter(([term]) => !common.includes(term))
        .filter(([term]) => sportsFacilitiesOf([amenityLabelOf(term)]).length || term === normalizeAmenityKey("Pickleball"))
        .forEach(([term]) => amenityOption(term, amenitySports));
    }

    function renderFilterOptions(total) {
      if (filtersShowButton) filtersShowButton.textContent = total ? `Show ${plural(total, "park")}` : "No parks to show";
      if (!filterOptionsBuilt) return;
      typeOptions.querySelectorAll(".option-chip").forEach((option) => {
        const on = option.dataset.type === filters.type;
        option.classList.toggle("is-active", on);
        option.setAttribute("aria-pressed", String(on));
      });
      cityOptions.querySelectorAll(".city-option").forEach((option) => {
        const on = option.dataset.city === filters.city;
        option.classList.toggle("is-active", on);
        option.setAttribute("aria-checked", String(on));
        option.tabIndex = on ? 0 : -1;
      });
      [amenityCommon, amenitySports].forEach((container) => {
        container.querySelectorAll(".option-chip").forEach((option) => {
          const on = activeAmenityTags.has(option.dataset.term);
          option.classList.toggle("is-active", on);
          option.setAttribute("aria-pressed", String(on));
        });
      });
    }

    let filtersOpener = null;
    function openFilters(opener) {
      if (!filtersDialog) return;
      buildFilterOptions();
      render({ fit: false });
      filtersOpener = opener || null;
      if (typeof filtersDialog.showModal === "function") filtersDialog.showModal();
      else filtersDialog.setAttribute("open", "");
    }
    function closeFilters() {
      if (!filtersDialog) return;
      if (typeof filtersDialog.close === "function") filtersDialog.close();
      else filtersDialog.removeAttribute("open");
    }

    // The full list of amenities, A to Z, inside the Filters modal.
    function renderAmenityTags() {
      if (!searchTags) return;
      searchTags.replaceChildren();
      [...amenityLabels.entries()].sort((left, right) => left[1].localeCompare(right[1])).forEach(([term, label]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "search-tag";
        button.textContent = label;
        button.setAttribute("aria-pressed", String(activeAmenityTags.has(term)));
        if (activeAmenityTags.has(term)) {
          button.classList.add("is-active");
        }
        button.addEventListener("click", () => {
          toggleAmenityFilter(term);
        });
        searchTags.append(button);
      });

      // the full list sits in a closed panel; its heading says how many are on
      const amenityFilterCount = document.getElementById("amenity-filter-count");
      if (amenityFilterCount) {
        amenityFilterCount.textContent = activeAmenityTags.size ? `${activeAmenityTags.size} selected` : "";
      }
    }

    // ------------------------------------------------------------------ phone list sheet

    function setSheet(state) {
      if (!appShell) return;
      appShell.dataset.sheet = state;
      const full = state === "full";
      if (sheetHandle) sheetHandle.setAttribute("aria-expanded", String(full));
      if (sheetHandleLabel) sheetHandleLabel.textContent = full ? "Show the map" : "Show the park list";
      if (showMapButton) showMapButton.hidden = !(phoneLayout() && full);
      updateMapInsets();
    }

    // On phones the map's credit sits just above the sheet (or the open park card).
    // Scrolls the list beside the map (and only the list) to a card. scrollIntoView would also
    // scroll the page and the phone sheet's hidden overflow, which moved the map off screen.
    function revealCard(card) {
      if (!sidebar || !wideLayout() || card.offsetParent !== sidebar) return;
      const top = card.offsetTop;
      const bottom = top + card.offsetHeight;
      const behavior = reducedMotion() ? "auto" : "smooth";
      if (top < sidebar.scrollTop) sidebar.scrollTo({ top: top - 16, behavior });
      else if (bottom > sidebar.scrollTop + sidebar.clientHeight) sidebar.scrollTo({ top: bottom - sidebar.clientHeight + 16, behavior });
    }

    // On phones the list sheet covers the bottom of the map: fit the parks above it.
    function sheetPadding() {
      const inset = mapFrame ? parseFloat(mapFrame.style.getPropertyValue("--map-bottom-inset")) || 0 : 0;
      return inset ? { paddingBottomRight: [0, inset] } : {};
    }

    // How much of the phone list shows when it starts half open; matches the
    // .sidebar transform in park-map.css (392px, less on short screens).
    function peekHeight() {
      return Math.max(160, Math.min(392, window.innerHeight - 380));
    }

    window.addEventListener("resize", () => updateMapInsets());

    function updateMapInsets() {
      if (!mapFrame) return;
      let inset = 0;
      if (phoneLayout() && appShell) {
        const sheet = appShell.dataset.sheet;
        inset = sheet === "collapsed" ? 64 : sheet === "peek" ? peekHeight() : 0;
        if (parkDetails && !parkDetails.hidden && sheet === "collapsed") inset += parkDetails.offsetHeight + 22;
      }
      mapFrame.style.setProperty("--map-bottom-inset", `${inset}px`);
    }

    // ------------------------------------------------------------------ park details

    let parkDetailsOpener;
    let parkDetailsCard = null;
    function closeParkDetails(options) {
      if (!parkDetails || parkDetails.hidden) return;
      parkDetails.hidden = true;
      parkDetailsCard = null;
      // The pin's popup is hidden behind this panel; close it too, so the next click on the
      // same pin opens the panel again instead of closing the popup.
      if (parkMap) parkMap.closePopup();
      if (phoneLayout() && appShell && appShell.dataset.sheet === "collapsed") setSheet("peek");
      updateMapInsets();
      forgetParkInAddress(options && options.fromHistory, options && options.replaceAddress);
      // back to where the visitor was, so the keyboard does not start over
      if (!(options && options.keepFocus) && parkDetailsOpener && document.contains(parkDetailsOpener)) {
        parkDetailsOpener.focus({ preventScroll: true });
      }
      parkDetailsOpener = null;
    }

    function showParkDetails(card, opener) {
      if (!parkDetails || !parkDetailsTitle || !parkDetailsLocation || !parkDetailsAddress || !parkDetailsAmenities || !parkDetailsEvents) {
        return;
      }
      const park = parksById.get(card.dataset.parkId);
      if (!park) return;
      parkDetailsTitle.textContent = park.name;
      placeLine(parkDetailsLocation, park, plural(park.amenities.length, "amenity", "amenities"));
      parkDetailsAddress.textContent = card.dataset.address ? `Address: ${card.dataset.address}` : "No address listed.";
      if (parkDetailsThumb) parkDetailsThumb.replaceChildren(mapThumbnail(Number(park.lat), Number(park.lng), 16));
      if (parkDetailsDirections) {
        const lat = Number(card.dataset.lat);
        const lng = Number(card.dataset.lng);
        const hasPoint = Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0);
        parkDetailsDirections.hidden = !hasPoint;
        if (hasPoint) parkDetailsDirections.href = "https://www.google.com/maps/dir/?api=1&destination=" + lat + "," + lng;
        else parkDetailsDirections.removeAttribute("href");
      }
      parkDetailsAmenities.textContent = park.amenities.length ? park.amenities.join(", ") : "No amenities listed.";

      parkDetailsEvents.replaceChildren();
      const events = (card.dataset.events || "")
        .split(/\r?\n|\s*\|\s*/)
        .map((event) => event.trim())
        .filter(Boolean);
      events.forEach((event) => {
        const item = document.createElement("li");
        item.textContent = event;
        parkDetailsEvents.append(item);
      });
      // a section with nothing to show is left out, not shown with a "none" line
      parkDetailsEvents.closest(".park-details-section").hidden = events.length === 0;

      let website;
      try {
        website = new URL(card.dataset.website);
      } catch (error) {
        website = null;
      }
      const hasWebsite = Boolean(website && (website.protocol === "https:" || website.protocol === "http:"));
      if (hasWebsite) {
        parkDetailsWebsite.href = website.href;
        parkDetailsWebsite.textContent = website.hostname;
      } else {
        parkDetailsWebsite.removeAttribute("href");
      }
      parkDetailsWebsite.hidden = !hasWebsite;
      parkDetailsNoWebsite.hidden = hasWebsite;
      parkDetailsWebsite.closest(".park-details-section").hidden = !hasWebsite;

      parkDetailsOpener = opener && typeof opener === "object" ? opener : card;
      parkDetailsCard = card;
      parkDetails.hidden = false;
      rememberParkInAddress(park.id, opener === "address");
      if (phoneLayout()) setSheet("collapsed");
      updateMapInsets();
      parkDetailsTitle.focus({ preventScroll: true });
    }

    // Opening a park adds one history entry (Back closes it); opening another park while
    // one is open only swaps the address. A park opened from a link (?park=) adds none.
    function rememberParkInAddress(parkId, fromLink) {
      if (document.body.dataset.page !== "map" || !window.history.pushState) return;
      const address = addressWith({ park: parkId });
      const state = window.history.state || {};
      try {
        if (fromLink || state.parkOpen) {
          window.history.replaceState({ parkOpen: true, fromLink: Boolean(fromLink || state.fromLink) }, "", address);
        } else {
          window.history.pushState({ parkOpen: true }, "", address);
        }
      } catch (error) {
        // the page works without the address
      }
    }

    function forgetParkInAddress(fromHistory, replaceAddress) {
      if (fromHistory || document.body.dataset.page !== "map") return;
      const state = window.history.state || {};
      if (!state.parkOpen) return;
      try {
        // a park closed because a filter hid it: the filters are written to this entry next
        if (state.fromLink || replaceAddress) window.history.replaceState(null, "", addressWith({ park: "" }));
        else window.history.back();
      } catch (error) {
        // the page works without the address
      }
    }

    window.addEventListener("popstate", () => {
      const state = window.history.state || {};
      if (state.parkOpen) {
        const parkId = new URLSearchParams(window.location.search).get("park");
        const card = parkId && cardsById.get(parkId);
        if (card && (!parkDetailsCard || parkDetailsCard !== card)) {
          selectPark(parkId);
          showParkDetails(card, "history");
        }
      } else if (parkDetails && !parkDetails.hidden) {
        closeParkDetails({ fromHistory: true, keepFocus: true });
      }
    });

    const parkDetailsCloseButton = document.getElementById("park-details-close");
    if (parkDetailsCloseButton) {
      parkDetailsCloseButton.addEventListener("click", () => closeParkDetails());
    }
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || (filtersDialog && filtersDialog.open)) return;
      if (parkDetails && !parkDetails.hidden) {
        closeParkDetails();
      } else if (phoneLayout() && appShell && appShell.dataset.sheet === "full") {
        setSheet("peek");
        if (sheetHandle) sheetHandle.focus();
      }
    });

    function distanceKmBetween(lat1, lng1, lat2, lng2) {
      const toRadians = (degrees) => (degrees * Math.PI) / 180;
      const earthRadiusKm = 6371;
      const deltaLat = toRadians(lat2 - lat1);
      const deltaLng = toRadians(lng2 - lng1);
      const a = Math.pow(Math.sin(deltaLat / 2), 2)
        + Math.pow(Math.sin(deltaLng / 2), 2) * Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2));
      return 2 * earthRadiusKm * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    // Visitors from far away (another state or country) get the map as it is: no
    // "8625 km away" and no flight to where they are.
    function isNearParks(location) {
      return parkCards.some((card) => distanceKmBetween(location.lat, location.lng, Number(card.dataset.lat), Number(card.dataset.lng)) <= 150);
    }

    // Distances are shown in miles, the unit US visitors read.
    function formatDistance(distanceKm) {
      const miles = distanceKm * 0.621371;
      return `${miles < 10 ? miles.toFixed(1) : miles.toFixed(0)} mi away`;
    }

    // The three parks nearest to the visitor, once their location is known.
    let recommendedParks = [];

    function highlightRecommendedParks(location) {
      const rankedParks = parkCards
        .map((card) => {
          const lat = Number(card.dataset.lat);
          const lng = Number(card.dataset.lng);
          const distanceKm = distanceKmBetween(location.lat, location.lng, lat, lng);
          return { card, distanceKm };
        })
        .sort((left, right) => left.distanceKm - right.distanceKm)
        .slice(0, 3);
      recommendedParks = rankedParks;

      parkCards.forEach((card) => card.classList.remove("is-recommended"));
      document.querySelectorAll(".recommended-badge").forEach((badge) => badge.remove());

      rankedParks.forEach(({ card, distanceKm }) => {
        card.classList.add("is-recommended");
        const cardTop = card.querySelector(".card-top");
        if (cardTop && !card.querySelector(".recommended-badge")) {
          const badge = document.createElement("span");
          badge.className = "recommended-badge";
          badge.textContent = `Recommended · ${formatDistance(distanceKm)}`;
          cardTop.append(badge);
        }
      });

      parkMarkers.forEach(({ card, marker, recommendationLabel }) => {
        const recommendedPark = rankedParks.find(({ card: recommendedCard }) => recommendedCard === card);
        if (recommendedPark) {
          recommendationLabel.textContent = `Recommended · ${formatDistance(recommendedPark.distanceKm)}`;
          recommendationLabel.hidden = false;
        } else {
          recommendationLabel.hidden = true;
        }
        marker.setIcon(markerIconFor(card));
      });

      // with a location, the list goes nearest first
      if (sortOrder && !sortOrder.querySelector('option[value="distance-asc"]')) {
        const option = document.createElement("option");
        option.value = "distance-asc";
        option.textContent = "Sort: Distance";
        sortOrder.append(option);
      }
      if (sortOrder) sortOrder.value = "distance-asc";
      currentPage = 1;
      render({ fit: false });
    }

    // ------------------------------------------------------------------ map pins

    function pillIcon(name) {
      const pill = document.createElement("span");
      const label = document.createElement("span");
      pill.className = "park-pill";
      label.textContent = name;
      pill.append(lineIcon("park"), label);
      return L.divIcon({ className: "park-marker-icon park-marker-icon--pill", html: pill, iconSize: null });
    }

    // A park's pin: the forest pill with its name when it is selected or its card is hovered,
    // the amber pin when it is one of the three nearest, else the redwood pin.
    function markerIconFor(card) {
      const parkId = card.dataset.parkId;
      if (parkId === selectedParkId || parkId === hoveredParkId) return pillIcon(parksById.get(parkId).name);
      return card.classList.contains("is-recommended") ? recommendedParkIcon : defaultParkIcon;
    }

    function refreshMarker(parkId) {
      if (!parkId || !defaultParkIcon) return;
      const entry = parkMarkers.find(({ park }) => park.id === parkId);
      if (entry) {
        entry.marker.setIcon(markerIconFor(entry.card));
        entry.marker.setZIndexOffset(parkId === selectedParkId || parkId === hoveredParkId ? 1000 : 0);
      }
    }

    function selectPark(parkId) {
      const previous = selectedParkId;
      selectedParkId = parkId;
      parkCards.forEach((card) => card.classList.toggle("is-selected", card.dataset.parkId === parkId));
      refreshMarker(previous);
      refreshMarker(parkId);
    }

    function hoverPark(parkId) {
      if (hoveredParkId === parkId) return;
      const previous = hoveredParkId;
      hoveredParkId = parkId;
      refreshMarker(previous);
      refreshMarker(parkId);
    }

    let userMovedMap = false;
    let ignoreMapMoves = false;
    function moveMapQuietly(move) {
      ignoreMapMoves = true;
      move();
      window.setTimeout(() => { ignoreMapMoves = false; }, 1200);
    }

    let lastLayerKey = null;
    function updateParkMarkerLayers(fit) {
      if (!markerLayer || !recommendedMarkerLayer) return;

      // Every park that matches gets a pin (grouped where they crowd), not only the 20 on
      // the list page. Paging the list or sorting it leaves the pins and the view alone.
      const shown = new Set(visibleParks.map((park) => park.id));
      const visibleMarkers = parkMarkers.filter(({ park }) => shown.has(park.id));
      const layerKey = visibleMarkers.map(({ park, card }) => park.id + (card.classList.contains("is-recommended") ? "*" : "")).sort().join(",");
      if (layerKey === lastLayerKey) return;
      lastLayerKey = layerKey;
      markerLayer.clearLayers();
      recommendedMarkerLayer.clearLayers();
      markerLayer.addLayers(visibleMarkers
        .filter(({ card }) => !card.classList.contains("is-recommended"))
        .map(({ marker }) => marker));
      visibleMarkers
        .filter(({ card }) => card.classList.contains("is-recommended"))
        .forEach(({ marker }) => recommendedMarkerLayer.addLayer(marker));

      if (fit && visibleMarkers.length > 0) {
        moveMapQuietly(() => parkMap.fitBounds(L.latLngBounds(visibleMarkers.map(({ marker }) => marker.getLatLng())).pad(0.12), Object.assign({ maxZoom: 15 }, sheetPadding())));
      }
    }

    // The location messages go away by themselves; a map that could not load stays announced.
    let mapStatusTimer;
    function showMapStatus(message, hideAfterMs) {
      if (!mapStatus) return;
      mapStatus.textContent = message;
      mapStatus.hidden = false;
      window.clearTimeout(mapStatusTimer);
      if (hideAfterMs) {
        mapStatusTimer = window.setTimeout(() => {
          mapStatus.hidden = true;
        }, hideAfterMs);
      }
    }

    // ------------------------------------------------------------------ page set-up

    if (parkGrid) {
      buildQuickChips();
      if (typeFilter) {
        Array.from(new Set(sanitizedParks.map((park) => park.category)))
          .sort((left, right) => left.localeCompare(right))
          .forEach((type) => {
            const option = document.createElement("option");
            option.value = type;
            option.textContent = type;
            typeFilter.append(option);
          });
        typeFilter.addEventListener("change", () => {
          filters.type = typeFilter.value;
          applyParkFilters();
        });
      }
      if (searchInput) {
        searchInput.addEventListener("input", () => {
          filters.query = searchInput.value;
          applyParkFilters();
        });
        // a search link (search.html?q=...) starts with its words in the box
        const initialQuery = new URLSearchParams(window.location.search).get("q") || "";
        if (initialQuery) {
          searchInput.value = initialQuery;
          filters.query = initialQuery;
        }
      }
      readFiltersFromAddress();
      if (searchForm) {
        searchForm.addEventListener("submit", (event) => {
          event.preventDefault();
          filters.query = searchInput ? searchInput.value : "";
          applyParkFilters();
          if (phoneLayout()) setSheet("full");
          if (parkCount) parkCount.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
        });
      }
      if (sortOrder) sortOrder.addEventListener("change", () => sortParkCards(sortOrder.value));
      [clearFiltersButton, resultsClearButton, filtersClearButton].forEach((button) => {
        if (button) button.addEventListener("click", clearAllFilters);
      });
      if (clearFiltersButton) clearFiltersButton.addEventListener("click", () => searchInput && searchInput.focus());
      // Filters needs the script, so its buttons are hidden in the page until now
      document.querySelectorAll("[data-open-filters], .filter-divider").forEach((element) => { element.hidden = false; });
      document.querySelectorAll("[data-open-filters]").forEach((button) => {
        button.addEventListener("click", () => openFilters(button));
      });
      document.querySelectorAll("[data-close-filters]").forEach((button) => {
        button.addEventListener("click", closeFilters);
      });
      if (filtersDialog) {
        // a click on the dimmed page around the panel closes it
        filtersDialog.addEventListener("click", (event) => {
          if (event.target === filtersDialog) closeFilters();
        });
        filtersDialog.addEventListener("close", () => {
          if (filtersOpener && document.contains(filtersOpener)) filtersOpener.focus({ preventScroll: true });
        });
      }
      if (chipsNextButton && quickChips) {
        const updateChipsNext = () => {
          chipsNextButton.hidden = quickChips.scrollWidth <= quickChips.clientWidth + 1;
          // fade the rail edge where more chips wait, so a chip at the edge reads as scrollable
          const maxScroll = quickChips.scrollWidth - quickChips.clientWidth;
          quickChips.toggleAttribute("data-more-start", quickChips.scrollLeft > 4);
          quickChips.toggleAttribute("data-more-end", maxScroll > 1 && quickChips.scrollLeft < maxScroll - 4);
        };
        quickChips.addEventListener("scroll", updateChipsNext, { passive: true });
        new MutationObserver(updateChipsNext).observe(quickChips, { childList: true });
        chipsNextButton.addEventListener("click", () => {
          const atEnd = quickChips.scrollLeft + quickChips.clientWidth >= quickChips.scrollWidth - 4;
          quickChips.scrollTo({ left: atEnd ? 0 : quickChips.scrollLeft + quickChips.clientWidth * 0.8, behavior: reducedMotion() ? "auto" : "smooth" });
        });
        window.addEventListener("resize", updateChipsNext);
        updateChipsNext();
      }

      // phones: the list is a sheet over the map that the visitor pulls up or down
      if (sheetHandle) {
        sheetHandle.addEventListener("click", () => {
          const state = appShell.dataset.sheet;
          setSheet(state === "full" ? "peek" : state === "collapsed" ? "peek" : "full");
        });
        let dragStart = null;
        const dragZone = [sheetHandle, document.querySelector(".results-header")].filter(Boolean);
        dragZone.forEach((zone) => {
          zone.addEventListener("pointerdown", (event) => {
            if (!phoneLayout() || event.target.closest("select, .results-clear")) return;
            dragStart = { y: event.clientY, state: appShell.dataset.sheet };
          });
        });
        window.addEventListener("pointerup", (event) => {
          if (!dragStart) return;
          const moved = event.clientY - dragStart.y;
          const from = dragStart.state;
          dragStart = null;
          if (Math.abs(moved) < 40) return;
          const order = ["collapsed", "peek", "full"];
          const index = order.indexOf(from) + (moved < 0 ? 1 : -1);
          setSheet(order[Math.max(0, Math.min(order.length - 1, index))]);
          sheetHandle.dataset.dragged = "true";
          window.setTimeout(() => { delete sheetHandle.dataset.dragged; }, 0);
        });
        sheetHandle.addEventListener("click", (event) => {
          if (sheetHandle.dataset.dragged) event.stopImmediatePropagation();
        }, true);
      }
      if (showMapButton) showMapButton.addEventListener("click", () => setSheet("peek"));
      // phones load 20 more parks as the list scrolls
      if (listSentinel && typeof IntersectionObserver !== "undefined") {
        new IntersectionObserver((entries) => {
          if (!entries.some((entry) => entry.isIntersecting) || !phoneLayout()) return;
          if (phoneLimit >= visibleParks.length) return;
          phoneLimit += PAGE_SIZE;
          render({ fit: false });
        }, { root: sidebar, rootMargin: "0px 0px 400px 0px" }).observe(listSentinel);
      }
      window.matchMedia("(max-width: 720px)").addEventListener("change", () => {
        setSheet("peek");
        render({ fit: false });
      });

      parkCards.forEach((card) => {
        card.addEventListener("mouseenter", () => hoverPark(card.dataset.parkId));
        card.addEventListener("mouseleave", () => hoverPark(null));
        card.addEventListener("focus", () => hoverPark(card.dataset.parkId));
        card.addEventListener("blur", () => hoverPark(null));
      });
    }

    // The details panel needs no map: a card opens it even when the map library could not
    // load (a school web filter, a CDN outage). With the map, the card also centres its pin.
    if (parkDetails) {
      parkCards.forEach((card) => {
        card.addEventListener("click", (event) => {
          event.preventDefault();
          selectPark(card.dataset.parkId);
          showParkDetails(card, card);
          if (!parkMap && mapSection) {
            mapSection.scrollIntoView({
              behavior: reducedMotion() ? "auto" : "smooth",
              block: "center"
            });
          }
        });
      });
    }

    const mapContainer = document.getElementById("park-map");
    // Where the map sits in a page that scrolls (the map page from 721 to 1024px wide, with
    // the list below the map) the mouse wheel and a one-finger swipe scroll the page, as they
    // do everywhere else on it. A click on the map hands it the wheel until the pointer
    // leaves; on touch screens two fingers move and zoom it. On phones the list is a sheet
    // over the map and the page does not scroll, so one finger moves the map there.
    const mapScrollsWithPage = () => document.body.dataset.page === "search"
      || window.matchMedia("(max-width: 1024px)").matches;
    const touchFirst = () => window.matchMedia("(pointer: coarse)").matches;
    const pageScrollsOverMap = () => mapScrollsWithPage() && !phoneLayout();
    if (mapContainer && (!window.L || !L.markerClusterGroup)) {
      showMapStatus("The interactive map could not load. Check your internet connection and refresh the page.");
    } else if (mapContainer) {
      // Start on the parks themselves: a first view somewhere else downloads map tiles that
      // are thrown away a moment later. Zoom 8 still shows the whole Bay Area on a phone;
      // further out the parks shrink to one dot.
      parkMap = L.map("park-map", { maxZoom: 19, minZoom: 8, scrollWheelZoom: !mapScrollsWithPage(), dragging: !(mapScrollsWithPage() && touchFirst()) });
      if (parkCards.length) {
        parkMap.fitBounds(L.latLngBounds(parkCards.map((card) => [Number(card.dataset.lat), Number(card.dataset.lng)])).pad(0.12));
      } else {
        parkMap.setView([defaultLocation.lat, defaultLocation.lng], 9);
      }

      let wheelHandedToMap = false;
      const updateMapGestures = () => {
        if (!pageScrollsOverMap()) {
          parkMap.scrollWheelZoom.enable();
          parkMap.dragging.enable();
          return;
        }
        if (!wheelHandedToMap) parkMap.scrollWheelZoom.disable();
        if (touchFirst()) parkMap.dragging.disable(); else parkMap.dragging.enable();
      };
      window.matchMedia("(max-width: 1024px)").addEventListener("change", updateMapGestures);
      window.matchMedia("(max-width: 720px)").addEventListener("change", updateMapGestures);
      updateMapGestures();
      mapContainer.addEventListener("click", () => {
        if (!pageScrollsOverMap()) return;
        wheelHandedToMap = true;
        parkMap.scrollWheelZoom.enable();
      });
      mapContainer.addEventListener("mouseleave", () => {
        if (!pageScrollsOverMap()) return;
        wheelHandedToMap = false;
        parkMap.scrollWheelZoom.disable();
      });
      // Say once how the map moves, the first time the page scroll passes over it.
      const hintsShown = new Set();
      const showGestureHint = (message) => {
        if (hintsShown.has(message)) return;
        hintsShown.add(message);
        showMapStatus(message, 3000);
      };
      mapContainer.addEventListener("wheel", () => {
        if (!parkMap.scrollWheelZoom.enabled()) showGestureHint("Click the map to zoom it with the mouse wheel.");
      }, { passive: true });
      mapContainer.addEventListener("touchmove", (event) => {
        if (event.touches.length === 1 && !parkMap.dragging.enabled()) showGestureHint("Use two fingers to move the map.");
      }, { passive: true });

      defaultParkIcon = L.divIcon({
        className: "park-marker-icon",
        html: '<span class="park-pin" aria-hidden="true"><span class="park-pin__body"></span></span>',
        iconSize: [38, 44],
        iconAnchor: [19, 42],
        popupAnchor: [0, -40]
      });
      recommendedParkIcon = L.divIcon({
        className: "park-marker-icon park-marker-icon--recommended",
        html: '<span class="park-pin park-pin--recommended" aria-hidden="true"><span class="park-pin__body"></span></span>',
        iconSize: [38, 44],
        iconAnchor: [19, 42],
        popupAnchor: [0, -40]
      });

      // Every matching park has a pin; pins that crowd share one with their count (a tap zooms
      // in, or spreads them out at the closest zoom). chunkedLoading keeps a thousand pins
      // from holding up the page.
      markerLayer = L.markerClusterGroup({
        maxClusterRadius: 40,
        chunkedLoading: true,
        showCoverageOnHover: false,
        spiderfyOnMaxZoom: true,
        iconCreateFunction: (cluster) => {
          const pin = document.createElement("span");
          const body = document.createElement("span");
          const count = document.createElement("span");
          pin.className = "park-pin";
          body.className = "park-pin__body";
          count.className = "park-pin__count";
          count.textContent = String(cluster.getChildCount());
          pin.append(body, count);
          return L.divIcon({ className: "park-marker-icon park-marker-icon--group", html: pin, iconSize: [38, 44], iconAnchor: [19, 42] });
        }
      }).addTo(parkMap);
      recommendedMarkerLayer = L.layerGroup().addTo(parkMap);

      const roadmapLayer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      });
      const satelliteLayer = L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        {
          maxZoom: 19,
          attribution: "Tiles &copy; Esri, Maxar, Earthstar Geographics, and the GIS User Community"
        }
      );
      const terrainLayer = L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        maxNativeZoom: 17,
        subdomains: "abc",
        attribution: 'Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, SRTM | Map style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a>'
      });
      const baseLayers = {
        Roadmap: roadmapLayer,
        Satellite: satelliteLayer,
        Terrain: terrainLayer
      };

      roadmapLayer.addTo(parkMap);

      const userLocationControl = L.control({ position: "topright" });
      userLocationControl.onAdd = () => {
        const container = L.DomUtil.create("div", "user-location-control leaflet-bar");
        const button = L.DomUtil.create("button", "user-location-button");
        button.type = "button";
        button.setAttribute("aria-label", "Recenter map to your location");
        button.title = "Recenter map to your location";
        button.append(lineIcon("locate"));
        button.addEventListener("click", () => locateUser(true));
        container.append(button);
        L.DomEvent.disableClickPropagation(container);
        L.DomEvent.disableScrollPropagation(container);
        return container;
      };
      const layersControl = L.control.layers(baseLayers, null, { collapsed: true, position: "topright" });
      // wide screens: zoom and location on the right; phones: on the left, as drawn
      const placeMapControls = () => {
        const side = phoneLayout() ? "topleft" : "topright";
        parkMap.zoomControl.remove();
        userLocationControl.remove();
        layersControl.remove();
        parkMap.zoomControl.setPosition(side).addTo(parkMap);
        userLocationControl.setPosition(side).addTo(parkMap);
        layersControl.addTo(parkMap);
      };
      placeMapControls();
      window.matchMedia("(max-width: 720px)").addEventListener("change", placeMapControls);

      const userLocationIcon = L.divIcon({
        className: "user-location-icon",
        html: '<span class="user-location-dot" aria-hidden="true"></span>',
        iconSize: [32, 32],
        iconAnchor: [16, 16],
        popupAnchor: [0, -16]
      });

      function showUserLocation(coords, shouldRecenter) {
        userLocation = { lat: coords.latitude, lng: coords.longitude };
        const position = [userLocation.lat, userLocation.lng];
        if (isNearParks(userLocation)) {
          highlightRecommendedParks(userLocation);
        }

        if (userLocationMarker) {
          userLocationMarker.setLatLng(position);
        } else {
          const popup = document.createElement("p");
          popup.className = "user-location-popup";
          popup.textContent = "Your location";
          userLocationMarker = L.marker(position, {
            icon: userLocationIcon,
            title: "Your location",
            keyboard: true,
            zIndexOffset: 1000
          }).bindPopup(popup).addTo(parkMap);
        }

        ignoreMapMoves = true;
        window.setTimeout(() => { ignoreMapMoves = false; }, 1500);
        if (shouldRecenter) {
          parkMap.flyTo(position, 14, { duration: 0.8 });
        } else if (recommendedParks.length) {
          // The visitor and the three parks nearest to them, all on screen and apart
          // (a fixed zoom 9 showed the whole Bay Area with every park in one spot).
          const nearby = L.latLngBounds([position].concat(recommendedParks.map(({ card }) => (
            [Number(card.dataset.lat), Number(card.dataset.lng)]
          )))).pad(0.25);
          if (reducedMotion()) {
            parkMap.fitBounds(nearby, { maxZoom: 15 });
          } else {
            parkMap.flyToBounds(nearby, { maxZoom: 15, duration: 0.8 });
          }
        }
      }

      function locateUser(shouldRecenter) {
        if (!navigator.geolocation) {
          showMapStatus("Your browser does not support location services.", 10000);
          return;
        }

        if (userLocation) {
          if (shouldRecenter) {
            moveMapQuietly(() => parkMap.flyTo([userLocation.lat, userLocation.lng], 14, { duration: 0.8 }));
          }
          return;
        }

        navigator.geolocation.getCurrentPosition(
          ({ coords }) => {
            showUserLocation(coords, shouldRecenter);
          },
          () => {
            showMapStatus("Your location is unavailable. Check your browser permissions and try again.", 10000);
          },
          { enableHighAccuracy: true, timeout: 8000, maximumAge: 120000 }
        );
      }

      // Centre the map on a park's pin (spreading out a shared pin first), then open it.
      function focusMarker(marker, isCurrent) {
        const reveal = () => {
          if (isCurrent && !isCurrent()) return;
          const location = marker.getLatLng();
          const zoom = Math.max(parkMap.getZoom(), 13);
          moveMapQuietly(() => parkMap.flyTo(location, zoom, { duration: reducedMotion() ? 0.1 : 0.6 }));
          marker.openPopup();
        };
        if (markerLayer.hasLayer(marker)) markerLayer.zoomToShowLayer(marker, reveal);
        else reveal();
      }

      sanitizedParks.forEach((park) => {
        const card = cardsById.get(park.id);
        const title = park.name;
        const address = park.address || `${park.city} park`;
        const sportsFacilities = sportsFacilitiesOf(park.amenities).join(", ");
        const marker = L.marker([
          Number(park.lat),
          Number(park.lng)
        ], { icon: defaultParkIcon, title });
        const popup = document.createElement("div");
        const popupTitle = document.createElement("p");
        const popupLocation = document.createElement("p");
        const popupAddress = document.createElement("p");

        popupTitle.className = "map-popup-title";
        popupTitle.textContent = title;
        popupLocation.className = "map-popup-location";
        popupLocation.textContent = `${park.city}, CA`;
        popupAddress.className = "map-popup-address";
        popupAddress.textContent = `Address: ${address}`;
        const recommendationLabel = document.createElement("p");
        recommendationLabel.className = "map-popup-recommended";
        recommendationLabel.hidden = true;
        popup.append(popupTitle, popupLocation, popupAddress, recommendationLabel);
        if (sportsFacilities) {
          const popupSports = document.createElement("p");
          popupSports.className = "map-popup-address";
          popupSports.textContent = `Sports facilities: ${sportsFacilities}`;
          popup.append(popupSports);
        }
        // The details panel shows the park, so the popup bubble is hidden (CSS) and must not
        // pan the map either; it still opens, which is what opens the panel.
        marker.bindPopup(L.popup({ className: "park-popup", autoPan: false }).setContent(popup));
        // A click and Enter both open the popup, and the details panel follows the popup:
        // Leaflet sends no click for Enter. The pin turns into the forest pill with the name and
        // the list scrolls to its card. When a card already opened these details, they stay.
        marker.on("popupopen", () => {
          selectPark(park.id);
          if (card.isConnected) revealCard(card);
          if (!parkDetails || (parkDetailsCard === card && !parkDetails.hidden)) return;
          showParkDetails(card, marker.getElement());
          // on phones the pin and its name stay in sight, above the park's card
          if (phoneLayout()) {
            const bottom = parseFloat(mapFrame.style.getPropertyValue("--map-bottom-inset")) || 0;
            moveMapQuietly(() => parkMap.panInside(marker.getLatLng(), {
              paddingTopLeft: [130, 70],
              paddingBottomRight: [130, bottom + 24],
              animate: !reducedMotion()
            }));
          }
        });
        parkMarkers.push({ card, park, marker, recommendationLabel });

        card.addEventListener("click", (event) => {
          event.preventDefault();
          const request = ++focusRequest;
          parkMap.invalidateSize({ pan: false });
          focusMarker(marker, () => request === focusRequest);
        });
      });

      // "Search this area" appears once the visitor has moved the map themself.
      ["pointerdown", "wheel", "keydown", "touchstart"].forEach((type) => {
        mapContainer.addEventListener(type, () => { userMovedMap = true; }, { passive: true });
      });
      parkMap.on("moveend", () => {
        if (!userMovedMap || ignoreMapMoves) return;
        userMovedMap = false;
        if (searchAreaButton) searchAreaButton.hidden = false;
      });
      if (searchAreaButton) {
        searchAreaButton.addEventListener("click", () => {
          filters.area = parkMap.getBounds();
          searchAreaButton.hidden = true;
          applyParkFilters({ fit: false });
          if (appShell && appShell.dataset.view === "map" && parkCount) parkCount.focus({ preventScroll: true });
        });
      }

      // Expand map hides the list; the collapse button or "Show list" brings it back.
      const setMapView = (view) => {
        if (!appShell) return;
        appShell.dataset.view = view;
        const expanded = view === "map";
        if (mapExpandButton) {
          mapExpandButton.setAttribute("aria-pressed", String(expanded));
          mapExpandButton.setAttribute("aria-label", expanded ? "Show the list beside the map" : "Expand the map");
        }
        if (showListButton) showListButton.hidden = !expanded;
        // the same place stays in the middle of the map as it grows or shrinks
        const center = parkMap.getCenter();
        window.requestAnimationFrame(() => {
          parkMap.invalidateSize({ pan: false });
          moveMapQuietly(() => parkMap.setView(center, parkMap.getZoom(), { animate: false }));
        });
      };
      if (mapExpandButton) {
        mapExpandButton.hidden = false;
        mapExpandButton.addEventListener("click", () => setMapView(appShell.dataset.view === "map" ? "list" : "map"));
      }
      if (showListButton) {
        showListButton.addEventListener("click", () => {
          setMapView("list");
          if (mapExpandButton) mapExpandButton.focus();
        });
      }

      const requestedParkId = new URLSearchParams(window.location.search).get("park");
      const linkedPark = parkMarkers.find(({ park }) => park.id === requestedParkId);

      if (parkGrid) setSheet("peek");
      render();
      window.setTimeout(() => parkMap.invalidateSize(), 0);

      if (document.body.dataset.page === "map" && linkedPark) {
        const index = visibleParks.findIndex((park) => park.id === linkedPark.park.id);
        if (index >= 0 && !phoneLayout()) {
          currentPage = Math.floor(index / PAGE_SIZE) + 1;
          render();
        }
        selectPark(linkedPark.park.id);
        showParkDetails(linkedPark.card, "address");
        focusMarker(linkedPark.marker);
      }

      if (typeof ResizeObserver !== "undefined") {
        const mapResizeObserver = new ResizeObserver(() => {
          window.requestAnimationFrame(() => parkMap.invalidateSize({ pan: false }));
        });
        mapResizeObserver.observe(mapContainer);
      } else {
        window.addEventListener("resize", () => parkMap.invalidateSize({ pan: false }));
      }

      // The browser asks for the visitor's location only when they press the location
      // button. A visitor who has allowed it before gets the nearest parks straight away.
      if (document.body.dataset.page === "map" && !linkedPark && navigator.permissions && navigator.permissions.query) {
        navigator.permissions.query({ name: "geolocation" })
          .then((permission) => {
            if (permission.state === "granted") locateUser(false);
          })
          .catch(() => {});
      }
    }

    if (parkGrid && !parkMap) render();
    if (parkGrid) setSheet("peek");

    // Links from the home page and the old pages: #search puts the cursor in the search
    // box, #parks opens the park list (#explore is the map as it starts).
    if (document.body.dataset.page === "map" && !(window.history.state && window.history.state.parkOpen)) {
      if (window.location.hash === "#search" && searchInput) {
        searchInput.focus({ preventScroll: true });
      } else if (window.location.hash === "#parks" && parkGrid) {
        if (phoneLayout()) setSheet("full");
        if (parkCount) {
          if (!parkCount.hasAttribute("tabindex")) parkCount.setAttribute("tabindex", "-1");
          parkCount.focus({ preventScroll: !phoneLayout() });
        }
      }
    }
