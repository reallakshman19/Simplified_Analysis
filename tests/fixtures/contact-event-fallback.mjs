// Independent sealed Stage1 simultaneous two-cantilever (not mechanically coupled) regression.
export function fallbackFixture(){return {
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
        "x": 1000,
        "y": 0,
        "z": 0,
        "meta": {
          "massKg": 100
        }
      },
      {
        "id": "C",
        "x": 0,
        "y": 1200,
        "z": 0,
        "restraint": "ANCHOR"
      },
      {
        "id": "D",
        "x": 1000,
        "y": 1200,
        "z": 0,
        "meta": {
          "massKg": 0
        }
      }
    ],
    "segments": [
      {
        "id": "AB",
        "type": "PIPE",
        "startNodeId": "A",
        "endNodeId": "B",
        "diameter": 100,
        "thickness": 5,
        "material": "Carbon Steel",
        "meta": {
          "massKg": 0,
          "modulusMPa": 200000,
          "poisson": 0.3,
          "fluidDensityKgM3": 0,
          "insulationThicknessMm": 0,
          "insulationDensityKgM3": 0,
          "stiffnessFactor": 1
        }
      },
      {
        "id": "CD",
        "type": "PIPE",
        "startNodeId": "C",
        "endNodeId": "D",
        "diameter": 100,
        "thickness": 5,
        "material": "Carbon Steel",
        "meta": {
          "massKg": 0,
          "modulusMPa": 200000,
          "poisson": 0.3,
          "fluidDensityKgM3": 0,
          "insulationThicknessMm": 0,
          "insulationDensityKgM3": 0,
          "stiffnessFactor": 1
        }
      }
    ]
  },
  "baseSettings": {
    "thermalEnabled": false,
    "pressureMPa": 0,
    "includeNodeLoads": true,
    "includeMovements": false,
    "contacts": [
      {
        "id": "shoe",
        "nodeId": "B",
        "normal": [
          0,
          0,
          1
        ],
        "bilateral": false,
        "normalStiffnessNPerMm": 7000,
        "tangentialStiffnessNPerMm": 12000,
        "gapMm": 0.4,
        "frictionCoefficient": 0.9
      },
      {
        "id": "other",
        "nodeId": "D",
        "normal": [
          0,
          0,
          1
        ],
        "bilateral": false,
        "normalStiffnessNPerMm": 9000,
        "tangentialStiffnessNPerMm": 16000,
        "gapMm": 0.7,
        "frictionCoefficient": 0.4
      }
    ],
    "accelerationMmS2": [
      0,
      0,
      0
    ],
    "caseMechanicalFactor": 1,
    "caseThermalFactor": 0,
    "contactToleranceN": 1e-08,
    "contactToleranceMm": 1e-09,
    "linearSolver": "dense"
  },
  "steps": [
    {
      "id": "s0",
      "settings": {
        "nodeLoadTerms": [
          {
            "nodeId": "B",
            "dof": "x",
            "value": 0,
            "mode": "REPLACE"
          },
          {
            "nodeId": "B",
            "dof": "z",
            "value": 0,
            "mode": "REPLACE"
          },
          {
            "nodeId": "D",
            "dof": "x",
            "value": 0,
            "mode": "REPLACE"
          },
          {
            "nodeId": "D",
            "dof": "z",
            "value": 0,
            "mode": "REPLACE"
          }
        ]
      }
    },
    {
      "id": "s1",
      "settings": {
        "nodeLoadTerms": [
          {
            "nodeId": "B",
            "dof": "x",
            "value": 12000,
            "mode": "REPLACE"
          },
          {
            "nodeId": "B",
            "dof": "z",
            "value": -4000,
            "mode": "REPLACE"
          },
          {
            "nodeId": "D",
            "dof": "x",
            "value": -16000,
            "mode": "REPLACE"
          },
          {
            "nodeId": "D",
            "dof": "z",
            "value": -2200,
            "mode": "REPLACE"
          }
        ]
      }
    },
    {
      "id": "s2",
      "settings": {
        "nodeLoadTerms": [
          {
            "nodeId": "B",
            "dof": "x",
            "value": -9000,
            "mode": "REPLACE"
          },
          {
            "nodeId": "B",
            "dof": "z",
            "value": 1000,
            "mode": "REPLACE"
          },
          {
            "nodeId": "D",
            "dof": "x",
            "value": 28000,
            "mode": "REPLACE"
          },
          {
            "nodeId": "D",
            "dof": "z",
            "value": -4400,
            "mode": "REPLACE"
          }
        ]
      }
    },
    {
      "id": "s3",
      "settings": {
        "nodeLoadTerms": [
          {
            "nodeId": "B",
            "dof": "x",
            "value": 25000,
            "mode": "REPLACE"
          },
          {
            "nodeId": "B",
            "dof": "z",
            "value": -4000,
            "mode": "REPLACE"
          },
          {
            "nodeId": "D",
            "dof": "x",
            "value": -18000,
            "mode": "REPLACE"
          },
          {
            "nodeId": "D",
            "dof": "z",
            "value": 2000,
            "mode": "REPLACE"
          }
        ]
      }
    },
    {
      "id": "s4",
      "settings": {
        "nodeLoadTerms": [
          {
            "nodeId": "B",
            "dof": "x",
            "value": -32000,
            "mode": "REPLACE"
          },
          {
            "nodeId": "B",
            "dof": "z",
            "value": -4000,
            "mode": "REPLACE"
          },
          {
            "nodeId": "D",
            "dof": "x",
            "value": 35000,
            "mode": "REPLACE"
          },
          {
            "nodeId": "D",
            "dof": "z",
            "value": -6000,
            "mode": "REPLACE"
          }
        ]
      }
    },
    {
      "id": "s5",
      "settings": {
        "nodeLoadTerms": [
          {
            "nodeId": "B",
            "dof": "x",
            "value": -32000,
            "mode": "REPLACE"
          },
          {
            "nodeId": "B",
            "dof": "z",
            "value": -4000,
            "mode": "REPLACE"
          },
          {
            "nodeId": "D",
            "dof": "x",
            "value": 35000,
            "mode": "REPLACE"
          },
          {
            "nodeId": "D",
            "dof": "z",
            "value": -6000,
            "mode": "REPLACE"
          }
        ]
      }
    }
  ]
};}
