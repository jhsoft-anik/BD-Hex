// GENERATED from app/src/main/java/com/bdhex/game/world/GeoMap.kt +
// TerrainBuilder.kt border (reference port — do not invent coordinates).
// Regenerate by parsing those Kotlin files; see docs/QA-EVIDENCE note.

export interface District { name: string; lat: number; lon: number }

export const DISTRICTS: District[] = [
  {
    "name": "Dhaka",
    "lat": 23.81,
    "lon": 90.41
  },
  {
    "name": "Gazipur",
    "lat": 23.99,
    "lon": 90.42
  },
  {
    "name": "Narayanganj",
    "lat": 23.62,
    "lon": 90.5
  },
  {
    "name": "Tangail",
    "lat": 24.25,
    "lon": 89.92
  },
  {
    "name": "Kishoreganj",
    "lat": 24.44,
    "lon": 90.78
  },
  {
    "name": "Narsingdi",
    "lat": 23.92,
    "lon": 90.72
  },
  {
    "name": "Munshiganj",
    "lat": 23.54,
    "lon": 90.53
  },
  {
    "name": "Manikganj",
    "lat": 23.86,
    "lon": 90.0
  },
  {
    "name": "Faridpur",
    "lat": 23.48,
    "lon": 89.84
  },
  {
    "name": "Madaripur",
    "lat": 23.17,
    "lon": 90.21
  },
  {
    "name": "Shariatpur",
    "lat": 23.24,
    "lon": 90.34
  },
  {
    "name": "Rajbari",
    "lat": 23.76,
    "lon": 89.65
  },
  {
    "name": "Gopalganj",
    "lat": 23.0,
    "lon": 89.83
  },
  {
    "name": "Chattogram",
    "lat": 22.36,
    "lon": 91.83
  },
  {
    "name": "Cox's Bazar",
    "lat": 21.44,
    "lon": 92.96
  },
  {
    "name": "Feni",
    "lat": 23.02,
    "lon": 91.4
  },
  {
    "name": "Cumilla",
    "lat": 23.47,
    "lon": 91.18
  },
  {
    "name": "Chandpur",
    "lat": 23.22,
    "lon": 90.64
  },
  {
    "name": "Brahmanbaria",
    "lat": 23.96,
    "lon": 91.22
  },
  {
    "name": "Khagrachari",
    "lat": 23.12,
    "lon": 91.98
  },
  {
    "name": "Rangamati",
    "lat": 22.65,
    "lon": 92.17
  },
  {
    "name": "Bandarban",
    "lat": 22.19,
    "lon": 92.22
  },
  {
    "name": "Lakshmipur",
    "lat": 22.94,
    "lon": 90.83
  },
  {
    "name": "Noakhali",
    "lat": 22.87,
    "lon": 91.1
  },
  {
    "name": "Khulna",
    "lat": 22.82,
    "lon": 89.57
  },
  {
    "name": "Jashore",
    "lat": 23.16,
    "lon": 89.18
  },
  {
    "name": "Satkhira",
    "lat": 22.72,
    "lon": 89.07
  },
  {
    "name": "Bagerhat",
    "lat": 22.65,
    "lon": 89.8
  },
  {
    "name": "Kushtia",
    "lat": 23.9,
    "lon": 89.12
  },
  {
    "name": "Chuadanga",
    "lat": 23.65,
    "lon": 88.85
  },
  {
    "name": "Meherpur",
    "lat": 23.78,
    "lon": 88.63
  },
  {
    "name": "Magura",
    "lat": 23.49,
    "lon": 89.42
  },
  {
    "name": "Narail",
    "lat": 23.17,
    "lon": 89.51
  },
  {
    "name": "Jhenaidah",
    "lat": 23.55,
    "lon": 89.18
  },
  {
    "name": "Rajshahi",
    "lat": 24.37,
    "lon": 88.6
  },
  {
    "name": "Bogura",
    "lat": 24.85,
    "lon": 89.37
  },
  {
    "name": "Pabna",
    "lat": 24.01,
    "lon": 89.24
  },
  {
    "name": "Sirajganj",
    "lat": 24.46,
    "lon": 89.7
  },
  {
    "name": "Natore",
    "lat": 24.41,
    "lon": 88.98
  },
  {
    "name": "Naogaon",
    "lat": 24.81,
    "lon": 88.93
  },
  {
    "name": "Joypurhat",
    "lat": 25.09,
    "lon": 89.02
  },
  {
    "name": "Chapainawabganj",
    "lat": 24.6,
    "lon": 88.28
  },
  {
    "name": "Sylhet",
    "lat": 24.89,
    "lon": 91.87
  },
  {
    "name": "Moulvibazar",
    "lat": 24.34,
    "lon": 91.77
  },
  {
    "name": "Habiganj",
    "lat": 24.38,
    "lon": 91.42
  },
  {
    "name": "Sunamganj",
    "lat": 25.07,
    "lon": 91.41
  },
  {
    "name": "Barishal",
    "lat": 22.7,
    "lon": 90.36
  },
  {
    "name": "Patuakhali",
    "lat": 22.34,
    "lon": 90.34
  },
  {
    "name": "Bhola",
    "lat": 22.69,
    "lon": 90.65
  },
  {
    "name": "Pirojpur",
    "lat": 22.58,
    "lon": 89.98
  },
  {
    "name": "Jhalokati",
    "lat": 22.64,
    "lon": 90.2
  },
  {
    "name": "Barguna",
    "lat": 22.15,
    "lon": 90.11
  },
  {
    "name": "Rangpur",
    "lat": 25.74,
    "lon": 89.25
  },
  {
    "name": "Dinajpur",
    "lat": 25.63,
    "lon": 88.65
  },
  {
    "name": "Gaibandha",
    "lat": 25.33,
    "lon": 89.55
  },
  {
    "name": "Kurigram",
    "lat": 25.81,
    "lon": 89.65
  },
  {
    "name": "Lalmonirhat",
    "lat": 25.99,
    "lon": 88.9
  },
  {
    "name": "Nilphamari",
    "lat": 25.93,
    "lon": 88.86
  },
  {
    "name": "Panchagarh",
    "lat": 26.34,
    "lon": 88.56
  },
  {
    "name": "Thakurgaon",
    "lat": 26.04,
    "lon": 88.46
  },
  {
    "name": "Mymensingh",
    "lat": 24.75,
    "lon": 90.42
  },
  {
    "name": "Sherpur",
    "lat": 25.02,
    "lon": 89.68
  },
  {
    "name": "Netrokona",
    "lat": 24.87,
    "lon": 90.73
  },
  {
    "name": "Jamalpur",
    "lat": 24.94,
    "lon": 89.95
  }
];

export interface RiverDef { name: string; points: [number, number][] }

export const RIVERS: RiverDef[] = [
  {
    "name": "Padma",
    "points": [
      [
        23.9,
        88.1
      ],
      [
        23.95,
        88.6
      ],
      [
        23.8,
        89.1
      ],
      [
        23.6,
        89.6
      ],
      [
        23.45,
        90.2
      ],
      [
        23.25,
        90.6
      ]
    ]
  },
  {
    "name": "Jamuna",
    "points": [
      [
        25.6,
        89.75
      ],
      [
        25.2,
        89.7
      ],
      [
        24.8,
        89.65
      ],
      [
        24.4,
        89.7
      ],
      [
        24.0,
        89.8
      ],
      [
        23.8,
        89.9
      ]
    ]
  },
  {
    "name": "Meghna",
    "points": [
      [
        23.22,
        90.64
      ],
      [
        22.9,
        90.8
      ],
      [
        22.6,
        90.9
      ],
      [
        22.3,
        91.0
      ],
      [
        22.1,
        91.2
      ],
      [
        21.9,
        91.4
      ]
    ]
  },
  {
    "name": "Tista",
    "points": [
      [
        26.2,
        89.0
      ],
      [
        25.9,
        89.2
      ],
      [
        25.6,
        89.5
      ],
      [
        25.3,
        89.6
      ]
    ]
  },
  {
    "name": "Surma-Kushiara",
    "points": [
      [
        25.2,
        92.2
      ],
      [
        25.0,
        91.9
      ],
      [
        24.9,
        91.6
      ],
      [
        24.7,
        91.3
      ],
      [
        24.4,
        91.0
      ]
    ]
  },
  {
    "name": "Karnaphuli",
    "points": [
      [
        22.5,
        92.4
      ],
      [
        22.4,
        92.1
      ],
      [
        22.35,
        91.9
      ],
      [
        22.27,
        91.83
      ]
    ]
  },
  {
    "name": "Buriganga-Shitalakshya",
    "points": [
      [
        23.72,
        90.28
      ],
      [
        23.78,
        90.42
      ],
      [
        23.7,
        90.56
      ],
      [
        23.62,
        90.66
      ]
    ]
  }
];

/** Simplified Bangladesh border polygon as [lon, lat] pairs. */
export const BORDER_LONLAT: [number, number][] = [
  [
    88.48,
    26.62
  ],
  [
    88.85,
    26.55
  ],
  [
    89.05,
    26.3
  ],
  [
    89.35,
    26.05
  ],
  [
    89.85,
    25.95
  ],
  [
    90.1,
    25.45
  ],
  [
    90.55,
    25.3
  ],
  [
    91.05,
    25.35
  ],
  [
    91.6,
    25.25
  ],
  [
    92.05,
    25.05
  ],
  [
    92.35,
    24.85
  ],
  [
    92.25,
    24.3
  ],
  [
    92.15,
    23.85
  ],
  [
    92.3,
    23.4
  ],
  [
    92.35,
    22.95
  ],
  [
    92.2,
    22.45
  ],
  [
    92.35,
    22.05
  ],
  [
    92.3,
    21.45
  ],
  [
    92.95,
    21.45
  ],
  [
    92.55,
    21.0
  ],
  [
    92.3,
    20.7
  ],
  [
    92.05,
    21.15
  ],
  [
    91.85,
    21.75
  ],
  [
    91.8,
    22.3
  ],
  [
    91.45,
    22.55
  ],
  [
    91.1,
    22.85
  ],
  [
    90.85,
    22.7
  ],
  [
    90.65,
    22.45
  ],
  [
    90.4,
    22.15
  ],
  [
    90.05,
    22.05
  ],
  [
    89.75,
    22.25
  ],
  [
    89.45,
    22.1
  ],
  [
    89.05,
    22.15
  ],
  [
    88.85,
    22.2
  ],
  [
    88.6,
    21.75
  ],
  [
    88.35,
    22.05
  ],
  [
    88.15,
    22.45
  ],
  [
    88.05,
    23.0
  ],
  [
    88.1,
    23.65
  ],
  [
    88.0,
    24.15
  ],
  [
    88.15,
    24.7
  ],
  [
    88.05,
    25.15
  ],
  [
    88.2,
    25.55
  ],
  [
    88.35,
    25.95
  ],
  [
    88.45,
    26.3
  ]
];
