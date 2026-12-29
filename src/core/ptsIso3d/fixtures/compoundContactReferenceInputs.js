// Frozen synthetic canonical requests generated with the independently derived
// manufactured equilibrium on Node 22.24.0. Do not regenerate at runtime.
export const COMPOUND_REFERENCE_INPUTS={
  "SLOPE_005_Z_SLIP": {
    "geometry": {
      "unit": "mm",
      "nodes": [
        {
          "id": "A",
          "x": 0,
          "y": 0,
          "z": 0,
          "restraint": "ANCHOR"
        },
        {
          "id": "B",
          "x": 2999.9625007031104,
          "y": 0,
          "z": 14.999812503515553,
          "restraint": "FREE"
        }
      ],
      "segments": [
        {
          "id": "P",
          "startNodeId": "A",
          "endNodeId": "B",
          "type": "PIPE",
          "diameter": 114.3,
          "thickness": 6,
          "material": "SYNTHETIC_EXPLICIT",
          "meta": {
            "densityKgM3": 7850,
            "fluidDensityKgM3": 0,
            "insulationMm": 0,
            "modulusMPa": 200000,
            "poisson": 0.3,
            "explicitModulusOverride": true
          }
        }
      ]
    },
    "settings": {
      "accelerationMmS2": [
        0,
        0,
        0
      ],
      "thermalEnabled": false,
      "pressureMPa": 0,
      "modulusMPa": 200000,
      "poisson": 0.3,
      "includeMovements": true,
      "linearSolver": "sparse",
      "contacts": [
        {
          "id": "REST",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0,
            0,
            1
          ],
          "gapMm": 0,
          "frictionCoefficient": 0.3
        },
        {
          "id": "GUIDE_NEG",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0,
            1,
            0
          ],
          "gapMm": 0.4,
          "frictionCoefficient": 0
        },
        {
          "id": "GUIDE_POS",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0,
            -1,
            0
          ],
          "gapMm": 0.4,
          "frictionCoefficient": 0
        },
        {
          "id": "STOP_NEG",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0.9999875002343701,
            0,
            0.004999937501171851
          ],
          "gapMm": 0.6,
          "frictionCoefficient": 0
        },
        {
          "id": "STOP_POS",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            -0.9999875002343701,
            0,
            -0.004999937501171851
          ],
          "gapMm": 0.6,
          "frictionCoefficient": 0
        }
      ],
      "nodeOverrides": {
        "B": {
          "loads": {
            "x": -82304.86761691805,
            "y": -393.09409401909284,
            "z": -1410.076114276989,
            "rx": 0,
            "ry": 0,
            "rz": 0
          }
        }
      }
    }
  },
  "SLOPE_025_Z_SLIP": {
    "geometry": {
      "unit": "mm",
      "nodes": [
        {
          "id": "A",
          "x": 0,
          "y": 0,
          "z": 0,
          "restraint": "ANCHOR"
        },
        {
          "id": "B",
          "x": 2910.4275004359956,
          "y": 0,
          "z": 727.6068751089989,
          "restraint": "FREE"
        }
      ],
      "segments": [
        {
          "id": "P",
          "startNodeId": "A",
          "endNodeId": "B",
          "type": "PIPE",
          "diameter": 114.3,
          "thickness": 6,
          "material": "SYNTHETIC_EXPLICIT",
          "meta": {
            "densityKgM3": 7850,
            "fluidDensityKgM3": 0,
            "insulationMm": 0,
            "modulusMPa": 200000,
            "poisson": 0.3,
            "explicitModulusOverride": true
          }
        }
      ]
    },
    "settings": {
      "accelerationMmS2": [
        0,
        0,
        0
      ],
      "thermalEnabled": false,
      "pressureMPa": 0,
      "modulusMPa": 200000,
      "poisson": 0.3,
      "includeMovements": true,
      "linearSolver": "sparse",
      "contacts": [
        {
          "id": "REST",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0,
            0,
            1
          ],
          "gapMm": 0,
          "frictionCoefficient": 0.3
        },
        {
          "id": "GUIDE_NEG",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0,
            1,
            0
          ],
          "gapMm": 0.4,
          "frictionCoefficient": 0
        },
        {
          "id": "GUIDE_POS",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0,
            -1,
            0
          ],
          "gapMm": 0.4,
          "frictionCoefficient": 0
        },
        {
          "id": "STOP_NEG",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0.9701425001453319,
            0,
            0.24253562503633297
          ],
          "gapMm": 0.6,
          "frictionCoefficient": 0
        },
        {
          "id": "STOP_POS",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            -0.9701425001453319,
            0,
            -0.24253562503633297
          ],
          "gapMm": 0.6,
          "frictionCoefficient": 0
        }
      ],
      "nodeOverrides": {
        "B": {
          "loads": {
            "x": -79860.61324569066,
            "y": -389.60809121239026,
            "z": -20891.86198134075,
            "rx": 0,
            "ry": 0,
            "rz": 0
          }
        }
      }
    }
  },
  "SLOPE_005_Z_REVERSE": {
    "geometry": {
      "unit": "mm",
      "nodes": [
        {
          "id": "A",
          "x": 0,
          "y": 0,
          "z": 0,
          "restraint": "ANCHOR"
        },
        {
          "id": "B",
          "x": 2999.9625007031104,
          "y": 0,
          "z": 14.999812503515553,
          "restraint": "FREE"
        }
      ],
      "segments": [
        {
          "id": "P",
          "startNodeId": "A",
          "endNodeId": "B",
          "type": "PIPE",
          "diameter": 114.3,
          "thickness": 6,
          "material": "SYNTHETIC_EXPLICIT",
          "meta": {
            "densityKgM3": 7850,
            "fluidDensityKgM3": 0,
            "insulationMm": 0,
            "modulusMPa": 200000,
            "poisson": 0.3,
            "explicitModulusOverride": true
          }
        }
      ]
    },
    "settings": {
      "accelerationMmS2": [
        0,
        0,
        0
      ],
      "thermalEnabled": false,
      "pressureMPa": 0,
      "modulusMPa": 200000,
      "poisson": 0.3,
      "includeMovements": true,
      "linearSolver": "sparse",
      "contacts": [
        {
          "id": "REST",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0,
            0,
            1
          ],
          "gapMm": 0,
          "frictionCoefficient": 0.3
        },
        {
          "id": "GUIDE_NEG",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0,
            1,
            0
          ],
          "gapMm": 0.4,
          "frictionCoefficient": 0
        },
        {
          "id": "GUIDE_POS",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0,
            -1,
            0
          ],
          "gapMm": 0.4,
          "frictionCoefficient": 0
        },
        {
          "id": "STOP_NEG",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0.9999875002343701,
            0,
            0.004999937501171851
          ],
          "gapMm": 0.6,
          "frictionCoefficient": 0
        },
        {
          "id": "STOP_POS",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            -0.9999875002343701,
            0,
            -0.004999937501171851
          ],
          "gapMm": 0.6,
          "frictionCoefficient": 0
        }
      ],
      "nodeOverrides": {
        "B": {
          "loads": {
            "x": 82304.86761691805,
            "y": 393.09409401909284,
            "z": -589.9238857230109,
            "rx": 0,
            "ry": 0,
            "rz": 0
          }
        }
      }
    }
  },
  "SLOPE_025_Z_REVERSE": {
    "geometry": {
      "unit": "mm",
      "nodes": [
        {
          "id": "A",
          "x": 0,
          "y": 0,
          "z": 0,
          "restraint": "ANCHOR"
        },
        {
          "id": "B",
          "x": 2910.4275004359956,
          "y": 0,
          "z": 727.6068751089989,
          "restraint": "FREE"
        }
      ],
      "segments": [
        {
          "id": "P",
          "startNodeId": "A",
          "endNodeId": "B",
          "type": "PIPE",
          "diameter": 114.3,
          "thickness": 6,
          "material": "SYNTHETIC_EXPLICIT",
          "meta": {
            "densityKgM3": 7850,
            "fluidDensityKgM3": 0,
            "insulationMm": 0,
            "modulusMPa": 200000,
            "poisson": 0.3,
            "explicitModulusOverride": true
          }
        }
      ]
    },
    "settings": {
      "accelerationMmS2": [
        0,
        0,
        0
      ],
      "thermalEnabled": false,
      "pressureMPa": 0,
      "modulusMPa": 200000,
      "poisson": 0.3,
      "includeMovements": true,
      "linearSolver": "sparse",
      "contacts": [
        {
          "id": "REST",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0,
            0,
            1
          ],
          "gapMm": 0,
          "frictionCoefficient": 0.3
        },
        {
          "id": "GUIDE_NEG",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0,
            1,
            0
          ],
          "gapMm": 0.4,
          "frictionCoefficient": 0
        },
        {
          "id": "GUIDE_POS",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0,
            -1,
            0
          ],
          "gapMm": 0.4,
          "frictionCoefficient": 0
        },
        {
          "id": "STOP_NEG",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0.9701425001453319,
            0,
            0.24253562503633297
          ],
          "gapMm": 0.6,
          "frictionCoefficient": 0
        },
        {
          "id": "STOP_POS",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            -0.9701425001453319,
            0,
            -0.24253562503633297
          ],
          "gapMm": 0.6,
          "frictionCoefficient": 0
        }
      ],
      "nodeOverrides": {
        "B": {
          "loads": {
            "x": 79860.61324569066,
            "y": 389.60809121239026,
            "z": 18891.86198134075,
            "rx": 0,
            "ry": 0,
            "rz": 0
          }
        }
      }
    }
  },
  "SLOPE_005_Y_SLIP": {
    "geometry": {
      "unit": "mm",
      "nodes": [
        {
          "id": "A",
          "x": 0,
          "y": 0,
          "z": 0,
          "restraint": "ANCHOR"
        },
        {
          "id": "B",
          "x": 2999.9625007031104,
          "y": 14.999812503515553,
          "z": 0,
          "restraint": "FREE"
        }
      ],
      "segments": [
        {
          "id": "P",
          "startNodeId": "A",
          "endNodeId": "B",
          "type": "PIPE",
          "diameter": 114.3,
          "thickness": 6,
          "material": "SYNTHETIC_EXPLICIT",
          "meta": {
            "densityKgM3": 7850,
            "fluidDensityKgM3": 0,
            "insulationMm": 0,
            "modulusMPa": 200000,
            "poisson": 0.3,
            "explicitModulusOverride": true
          }
        }
      ]
    },
    "settings": {
      "accelerationMmS2": [
        0,
        0,
        0
      ],
      "thermalEnabled": false,
      "pressureMPa": 0,
      "modulusMPa": 200000,
      "poisson": 0.3,
      "includeMovements": true,
      "linearSolver": "sparse",
      "contacts": [
        {
          "id": "REST",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0,
            1,
            0
          ],
          "gapMm": 0,
          "frictionCoefficient": 0.3
        },
        {
          "id": "GUIDE_NEG",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0,
            0,
            -1
          ],
          "gapMm": 0.4,
          "frictionCoefficient": 0
        },
        {
          "id": "GUIDE_POS",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0,
            0,
            1
          ],
          "gapMm": 0.4,
          "frictionCoefficient": 0
        },
        {
          "id": "STOP_NEG",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0.9999875002343701,
            0.004999937501171851,
            0
          ],
          "gapMm": 0.6,
          "frictionCoefficient": 0
        },
        {
          "id": "STOP_POS",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            -0.9999875002343701,
            -0.004999937501171851,
            0
          ],
          "gapMm": 0.6,
          "frictionCoefficient": 0
        }
      ],
      "nodeOverrides": {
        "B": {
          "loads": {
            "x": -82304.86761691805,
            "y": -1410.076114276989,
            "z": 393.09409401909284,
            "rx": 0,
            "ry": 0,
            "rz": 0
          }
        }
      }
    }
  },
  "SLOPE_ZERO_GUIDE": {
    "geometry": {
      "unit": "mm",
      "nodes": [
        {
          "id": "A",
          "x": 0,
          "y": 0,
          "z": 0,
          "restraint": "ANCHOR"
        },
        {
          "id": "B",
          "x": 2999.9625007031104,
          "y": 0,
          "z": 14.999812503515553,
          "restraint": "FREE"
        }
      ],
      "segments": [
        {
          "id": "P",
          "startNodeId": "A",
          "endNodeId": "B",
          "type": "PIPE",
          "diameter": 114.3,
          "thickness": 6,
          "material": "SYNTHETIC_EXPLICIT",
          "meta": {
            "densityKgM3": 7850,
            "fluidDensityKgM3": 0,
            "insulationMm": 0,
            "modulusMPa": 200000,
            "poisson": 0.3,
            "explicitModulusOverride": true
          }
        }
      ]
    },
    "settings": {
      "accelerationMmS2": [
        0,
        0,
        0
      ],
      "thermalEnabled": false,
      "pressureMPa": 0,
      "modulusMPa": 200000,
      "poisson": 0.3,
      "includeMovements": true,
      "linearSolver": "sparse",
      "contacts": [
        {
          "id": "REST",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0,
            0,
            1
          ],
          "gapMm": 0,
          "frictionCoefficient": 0.3
        },
        {
          "id": "GUIDE_BILATERAL",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0,
            1,
            0
          ],
          "gapMm": 0,
          "frictionCoefficient": 0,
          "bilateral": true
        },
        {
          "id": "STOP_NEG",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0.9999875002343701,
            0,
            0.004999937501171851
          ],
          "gapMm": 0.6,
          "frictionCoefficient": 0
        },
        {
          "id": "STOP_POS",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            -0.9999875002343701,
            0,
            -0.004999937501171851
          ],
          "gapMm": 0.6,
          "frictionCoefficient": 0
        }
      ],
      "nodeOverrides": {
        "B": {
          "loads": {
            "x": -82355.25156857714,
            "y": -200,
            "z": -1410.076114276989,
            "rx": 0,
            "ry": 0,
            "rz": 0
          }
        }
      }
    }
  },
  "SLOPE_ZERO_STOP": {
    "geometry": {
      "unit": "mm",
      "nodes": [
        {
          "id": "A",
          "x": 0,
          "y": 0,
          "z": 0,
          "restraint": "ANCHOR"
        },
        {
          "id": "B",
          "x": 2999.9625007031104,
          "y": 0,
          "z": 14.999812503515553,
          "restraint": "FREE"
        }
      ],
      "segments": [
        {
          "id": "P",
          "startNodeId": "A",
          "endNodeId": "B",
          "type": "PIPE",
          "diameter": 114.3,
          "thickness": 6,
          "material": "SYNTHETIC_EXPLICIT",
          "meta": {
            "densityKgM3": 7850,
            "fluidDensityKgM3": 0,
            "insulationMm": 0,
            "modulusMPa": 200000,
            "poisson": 0.3,
            "explicitModulusOverride": true
          }
        }
      ]
    },
    "settings": {
      "accelerationMmS2": [
        0,
        0,
        0
      ],
      "thermalEnabled": false,
      "pressureMPa": 0,
      "modulusMPa": 200000,
      "poisson": 0.3,
      "includeMovements": true,
      "linearSolver": "sparse",
      "contacts": [
        {
          "id": "REST",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0,
            0,
            1
          ],
          "gapMm": 0,
          "frictionCoefficient": 0.3
        },
        {
          "id": "GUIDE_NEG",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0,
            1,
            0
          ],
          "gapMm": 0.4,
          "frictionCoefficient": 0
        },
        {
          "id": "GUIDE_POS",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0,
            -1,
            0
          ],
          "gapMm": 0.4,
          "frictionCoefficient": 0
        },
        {
          "id": "STOP_BILATERAL",
          "nodeId": "B",
          "axis": "CUSTOM",
          "normal": [
            0.9999875002343701,
            0,
            0.004999937501171851
          ],
          "gapMm": 0,
          "frictionCoefficient": 0,
          "bilateral": true
        }
      ],
      "nodeOverrides": {
        "B": {
          "loads": {
            "x": -399.99500009374805,
            "y": -526.6854752198789,
            "z": -1001.9999750004688,
            "rx": 0,
            "ry": 0,
            "rz": 0
          }
        }
      }
    }
  },
  "RIGID_JOINT_Z_SLIP": {
    "geometry": {
      "unit": "mm",
      "nodes": [
        {
          "id": "A",
          "x": 0,
          "y": 0,
          "z": 0,
          "restraint": "ANCHOR"
        },
        {
          "id": "B",
          "x": 3000,
          "y": 0,
          "z": 0,
          "restraint": "FREE"
        },
        {
          "id": "C",
          "x": 3300,
          "y": 0,
          "z": 0,
          "restraint": "FREE"
        },
        {
          "id": "D",
          "x": 3300,
          "y": 250,
          "z": 0,
          "restraint": "FREE"
        }
      ],
      "segments": [
        {
          "id": "P",
          "startNodeId": "A",
          "endNodeId": "B",
          "type": "PIPE",
          "diameter": 114.3,
          "thickness": 6,
          "material": "SYNTHETIC_EXPLICIT",
          "meta": {
            "densityKgM3": 7850,
            "fluidDensityKgM3": 0,
            "insulationMm": 0,
            "modulusMPa": 200000,
            "poisson": 0.3,
            "explicitModulusOverride": true
          }
        },
        {
          "id": "R1",
          "startNodeId": "B",
          "endNodeId": "C",
          "type": "RIGID",
          "diameter": 114.3,
          "thickness": 6,
          "material": "SYNTHETIC_EXPLICIT",
          "meta": {
            "densityKgM3": 7850,
            "fluidDensityKgM3": 0,
            "insulationMm": 0,
            "modulusMPa": 200000,
            "poisson": 0.3,
            "explicitModulusOverride": true,
            "rigid": true,
            "massKg": 10,
            "massScope": "OWNER",
            "massBasis": "USER_OVERRIDE",
            "massSource": "SYNTHETIC_EXPLICIT",
            "fluidMassKg": 0,
            "massCenterFraction": 0.5,
            "massCenterOffsetMm": [
              0,
              0,
              0
            ]
          }
        },
        {
          "id": "R2",
          "startNodeId": "C",
          "endNodeId": "D",
          "type": "RIGID",
          "diameter": 114.3,
          "thickness": 6,
          "material": "SYNTHETIC_EXPLICIT",
          "meta": {
            "densityKgM3": 7850,
            "fluidDensityKgM3": 0,
            "insulationMm": 0,
            "modulusMPa": 200000,
            "poisson": 0.3,
            "explicitModulusOverride": true,
            "rigid": true,
            "massKg": 20,
            "massScope": "OWNER",
            "massBasis": "USER_OVERRIDE",
            "massSource": "SYNTHETIC_EXPLICIT",
            "fluidMassKg": 0,
            "massCenterFraction": 0.5,
            "massCenterOffsetMm": [
              0,
              0,
              0
            ]
          }
        }
      ]
    },
    "settings": {
      "accelerationMmS2": [
        0,
        0,
        0
      ],
      "thermalEnabled": false,
      "pressureMPa": 0,
      "modulusMPa": 200000,
      "poisson": 0.3,
      "includeMovements": true,
      "linearSolver": "sparse",
      "contacts": [
        {
          "id": "REST",
          "nodeId": "C",
          "axis": "CUSTOM",
          "normal": [
            0,
            0,
            1
          ],
          "gapMm": 2.140490267808667,
          "frictionCoefficient": 0.3
        }
      ],
      "nodeOverrides": {
        "D": {
          "loads": {
            "x": 500.09066653408377,
            "y": 999.999986299299,
            "z": -1120,
            "rx": 292000,
            "ry": -28000,
            "rz": -74977.33336647906
          }
        }
      }
    }
  },
  "RIGID_JOINT_Y_SLIP": {
    "geometry": {
      "unit": "mm",
      "nodes": [
        {
          "id": "A",
          "x": 0,
          "y": 0,
          "z": 0,
          "restraint": "ANCHOR"
        },
        {
          "id": "B",
          "x": 3000,
          "y": 0,
          "z": 0,
          "restraint": "FREE"
        },
        {
          "id": "C",
          "x": 3300,
          "y": 0,
          "z": 0,
          "restraint": "FREE"
        },
        {
          "id": "D",
          "x": 3300,
          "y": 0,
          "z": -250,
          "restraint": "FREE"
        }
      ],
      "segments": [
        {
          "id": "P",
          "startNodeId": "A",
          "endNodeId": "B",
          "type": "PIPE",
          "diameter": 114.3,
          "thickness": 6,
          "material": "SYNTHETIC_EXPLICIT",
          "meta": {
            "densityKgM3": 7850,
            "fluidDensityKgM3": 0,
            "insulationMm": 0,
            "modulusMPa": 200000,
            "poisson": 0.3,
            "explicitModulusOverride": true
          }
        },
        {
          "id": "R1",
          "startNodeId": "B",
          "endNodeId": "C",
          "type": "RIGID",
          "diameter": 114.3,
          "thickness": 6,
          "material": "SYNTHETIC_EXPLICIT",
          "meta": {
            "densityKgM3": 7850,
            "fluidDensityKgM3": 0,
            "insulationMm": 0,
            "modulusMPa": 200000,
            "poisson": 0.3,
            "explicitModulusOverride": true,
            "rigid": true,
            "massKg": 10,
            "massScope": "OWNER",
            "massBasis": "USER_OVERRIDE",
            "massSource": "SYNTHETIC_EXPLICIT",
            "fluidMassKg": 0,
            "massCenterFraction": 0.5,
            "massCenterOffsetMm": [
              0,
              0,
              0
            ]
          }
        },
        {
          "id": "R2",
          "startNodeId": "C",
          "endNodeId": "D",
          "type": "RIGID",
          "diameter": 114.3,
          "thickness": 6,
          "material": "SYNTHETIC_EXPLICIT",
          "meta": {
            "densityKgM3": 7850,
            "fluidDensityKgM3": 0,
            "insulationMm": 0,
            "modulusMPa": 200000,
            "poisson": 0.3,
            "explicitModulusOverride": true,
            "rigid": true,
            "massKg": 20,
            "massScope": "OWNER",
            "massBasis": "USER_OVERRIDE",
            "massSource": "SYNTHETIC_EXPLICIT",
            "fluidMassKg": 0,
            "massCenterFraction": 0.5,
            "massCenterOffsetMm": [
              0,
              0,
              0
            ]
          }
        }
      ]
    },
    "settings": {
      "accelerationMmS2": [
        0,
        0,
        0
      ],
      "thermalEnabled": false,
      "pressureMPa": 0,
      "modulusMPa": 200000,
      "poisson": 0.3,
      "includeMovements": true,
      "linearSolver": "sparse",
      "contacts": [
        {
          "id": "REST",
          "nodeId": "C",
          "axis": "CUSTOM",
          "normal": [
            0,
            1,
            0
          ],
          "gapMm": 2.140490267808667,
          "frictionCoefficient": 0.3
        }
      ],
      "nodeOverrides": {
        "D": {
          "loads": {
            "x": 500.09066653408377,
            "y": -1120,
            "z": -999.999986299299,
            "rx": 292000,
            "ry": -74977.33336647906,
            "rz": 28000
          }
        }
      }
    }
  },
  "RIGID_JOINT_OPEN": {
    "geometry": {
      "unit": "mm",
      "nodes": [
        {
          "id": "A",
          "x": 0,
          "y": 0,
          "z": 0,
          "restraint": "ANCHOR"
        },
        {
          "id": "B",
          "x": 3000,
          "y": 0,
          "z": 0,
          "restraint": "FREE"
        },
        {
          "id": "C",
          "x": 3300,
          "y": 0,
          "z": 0,
          "restraint": "FREE"
        },
        {
          "id": "D",
          "x": 3300,
          "y": 250,
          "z": 0,
          "restraint": "FREE"
        }
      ],
      "segments": [
        {
          "id": "P",
          "startNodeId": "A",
          "endNodeId": "B",
          "type": "PIPE",
          "diameter": 114.3,
          "thickness": 6,
          "material": "SYNTHETIC_EXPLICIT",
          "meta": {
            "densityKgM3": 7850,
            "fluidDensityKgM3": 0,
            "insulationMm": 0,
            "modulusMPa": 200000,
            "poisson": 0.3,
            "explicitModulusOverride": true
          }
        },
        {
          "id": "R1",
          "startNodeId": "B",
          "endNodeId": "C",
          "type": "RIGID",
          "diameter": 114.3,
          "thickness": 6,
          "material": "SYNTHETIC_EXPLICIT",
          "meta": {
            "densityKgM3": 7850,
            "fluidDensityKgM3": 0,
            "insulationMm": 0,
            "modulusMPa": 200000,
            "poisson": 0.3,
            "explicitModulusOverride": true,
            "rigid": true,
            "massKg": 10,
            "massScope": "OWNER",
            "massBasis": "USER_OVERRIDE",
            "massSource": "SYNTHETIC_EXPLICIT",
            "fluidMassKg": 0,
            "massCenterFraction": 0.5,
            "massCenterOffsetMm": [
              0,
              0,
              0
            ]
          }
        },
        {
          "id": "R2",
          "startNodeId": "C",
          "endNodeId": "D",
          "type": "RIGID",
          "diameter": 114.3,
          "thickness": 6,
          "material": "SYNTHETIC_EXPLICIT",
          "meta": {
            "densityKgM3": 7850,
            "fluidDensityKgM3": 0,
            "insulationMm": 0,
            "modulusMPa": 200000,
            "poisson": 0.3,
            "explicitModulusOverride": true,
            "rigid": true,
            "massKg": 20,
            "massScope": "OWNER",
            "massBasis": "USER_OVERRIDE",
            "massSource": "SYNTHETIC_EXPLICIT",
            "fluidMassKg": 0,
            "massCenterFraction": 0.5,
            "massCenterOffsetMm": [
              0,
              0,
              0
            ]
          }
        }
      ]
    },
    "settings": {
      "accelerationMmS2": [
        0,
        0,
        0
      ],
      "thermalEnabled": false,
      "pressureMPa": 0,
      "modulusMPa": 200000,
      "poisson": 0.3,
      "includeMovements": true,
      "linearSolver": "sparse",
      "contacts": [
        {
          "id": "REST",
          "nodeId": "C",
          "axis": "CUSTOM",
          "normal": [
            0,
            0,
            1
          ],
          "gapMm": 0,
          "frictionCoefficient": 0.3
        }
      ],
      "nodeOverrides": {
        "D": {
          "loads": {
            "x": 500,
            "y": 700,
            "z": 120,
            "rx": -18000,
            "ry": 44000,
            "rz": -75000
          }
        }
      }
    }
  }
};
