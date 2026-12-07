# Pipe Solver validation record

**PASS** · 36/36 browser cases · 18/18 analytical comparisons

- **Input basis** [SIMULATED]
- **Source revision** 51e962df8a58b839bd2e099e02f6a97f505d8402 with local source changes
- **Source SHA-256** 3c29e75202f11a49adb8005a06adf8f1fb802193a9ab40a60207abcb936c1d60
- **Reproduce** npm run benchmark:pipe-solver
- **Numerical tolerance** max(absolute, relative × |expected|) with absolute 1e-8 and relative 1e-9.

The [JSON record](pipe-solver-validation.json) contains case inputs, precision, units, and browser observations.

| Subtab | Configuration | Executed method | Case | Solver verdict | Test | Input SHA-256 |
| --- | --- | --- | --- | --- | --- | --- |
| workspace | RVM pipe and support | GUIDED_CANTILEVER | PRIMARY | — | **PASS** | `7f2618483d30bec3fbf7bd367933dbcf2e83b6f1d04abf59aeb4d80ddf424a88` |
| workspace | RVM pipe and support | 2D_BUNDLE | PRIMARY | — | **PASS** | `7f2618483d30bec3fbf7bd367933dbcf2e83b6f1d04abf59aeb4d80ddf424a88` |
| 2d | L-Shape | GUIDED_CANTILEVER | PRIMARY | SCREENING_ONLY | **PASS** | `b5d69437e7a307577b6f849b216afb771bf0fde1b1b6d58af954fdd977517999` |
| 2d | L-Shape | 2D_BUNDLE | PRIMARY | SCREENING_ONLY | **PASS** | `8696ee442c57d1774c9024517cb217f6be3832857dbbf62bfb9c5a12e56f43d7` |
| 2d | Z-Shape | GUIDED_CANTILEVER | PRIMARY | SCREENING_ONLY | **PASS** | `7d8b18210a0a079429aa1bc0618b00c1d247e66802b8a7cda3ea65867c26772f` |
| 2d | Z-Shape | 2D_BUNDLE | PRIMARY | SCREENING_ONLY | **PASS** | `9ba285b1494cf4a5ca4c5c6f08816948b8d46ecacebda82f700d2c6cbd0311ba` |
| 2d | U-Loop | GUIDED_CANTILEVER | PRIMARY | SCREENING_ONLY | **PASS** | `f0c6c1c3ed66fd7b1f9553015e04a77853ab038761f362cca3231491ab6f1361` |
| 2d | U-Loop | 2D_BUNDLE | PRIMARY | SCREENING_ONLY | **PASS** | `bccc97c579df1dec49794185f9baa96ba7961b55061ed26501abcad819be4735` |
| 3d | L-bend | GUIDED_CANTILEVER | PRIMARY | SCREENING_ONLY | **PASS** | `14012cf9e3c19158595dc0686eab2f4c935818a744467185c18d78e8ef75029f` |
| 3d | L-bend | 2D_BUNDLE | PRIMARY | SCREENING_ONLY | **PASS** | `e4935b7e74a50a3a8f8ba5d50bbbd04a9b64944087d4ddb263512a058f1d8094` |
| 3d | Z-offset | GUIDED_CANTILEVER | PRIMARY | SCREENING_ONLY | **PASS** | `b5e0840682405c79103cd6251ac1ad649694b68125be7bc1c97a9a6ec1cf2ec3` |
| 3d | Z-offset | 2D_BUNDLE | PRIMARY | SCREENING_ONLY | **PASS** | `67e81a3df7196ec3e14ae9ca3fd4704d6742dc4e4118b3b94a79bc0fe475ca0d` |
| 3d | U-Loop | GUIDED_CANTILEVER | PRIMARY | SCREENING_ONLY | **PASS** | `bd83fea036cc1e08d5e9ad4b3422efb2a8ebab9f9e2b174dcb5f351d5d68abef` |
| 3d | U-Loop | 2D_BUNDLE | PRIMARY | SCREENING_ONLY | **PASS** | `268d97494418ae29cafdb9e8f02998c874dc9aada8018d327057a748481729f9` |
| 3d | Ten-leg multiplane | GUIDED_CANTILEVER | PRIMARY | PASSED | **PASS** | `87f33c136b580d02f36110a844ad5cb9710ff73f1f83e3e3e843d64bb4573506` |
| 3d | Ten-leg multiplane | 2D_BUNDLE | PRIMARY | PASSED | **PASS** | `414a07438950c8e6198bdf0a591dcfe1f88c6f8568bbdd04ee79f4a2950e3d44` |
| piperack | Standalone U-loop | GUIDED_CANTILEVER | PRIMARY | PASSED | **PASS** | `189e1d2e4f7ad9dd0ab09d809f4d7d46f7ace0923acbc3d0f922799fb0e34ec9` |
| piperack | Standalone U-loop | 2D_BUNDLE | PRIMARY | PASSED | **PASS** | `aecea27002538b585d8521a354756fa658a018e4674f9e7a8f9b87bd229abdad` |
| piperack | Three nested U-loops | GUIDED_CANTILEVER | PRIMARY | PASSED | **PASS** | `9478d796c3e381c1796586406091b74fdd9f93d93335d00bce95ad3be68d0f14` |
| piperack | Three nested U-loops | 2D_BUNDLE | PRIMARY | PASSED | **PASS** | `c5b84328c31d30c39821508b783b6511844cb7a961423596d97de43afc124663` |
| config | NPS 8 Schedule 40 carbon steel | GUIDED_CANTILEVER | PRIMARY | — | **PASS** | `74d0fd112b0897b3667749dfb3c58f48e2ffb5a0d50ea945b3d8510144c35905` |
| config | NPS 8 Schedule 40 carbon steel | 2D_BUNDLE | PRIMARY | — | **PASS** | `74d0fd112b0897b3667749dfb3c58f48e2ffb5a0d50ea945b3d8510144c35905` |
| debug | 3D Ten-leg multiplane trace | GUIDED_CANTILEVER | PRIMARY | — | **PASS** | `682bb70dacc09c1ba955f8dcb9bdf9e6e6695faa92491f54873e73e68421153c` |
| debug | 3D Ten-leg multiplane trace | 2D_BUNDLE | PRIMARY | — | **PASS** | `682bb70dacc09c1ba955f8dcb9bdf9e6e6695faa92491f54873e73e68421153c` |
| 2d | U-Loop overstress | GUIDED_CANTILEVER | REGRESSION | FAILED | **PASS** | `4d8314238483c78a6715e3547a2374dc4b54564b50fa774ccdc22bae492b232c` |
| 2d | U-Loop overstress | 2D_BUNDLE | REGRESSION | FAILED | **PASS** | `dd80003ebf42706d2ab36d1805b64a139d59aa25477da7b87535fc9fad6cfcf1` |
| 2d | U-Loop width equals span | GUIDED_CANTILEVER | REGRESSION | — | **PASS** | `bfe1113910a9dfd8c23a75c31d4e55b08bcc025a5ce51fe4cacc54dc4e1619ef` |
| 2d | U-Loop width equals span | 2D_BUNDLE | REGRESSION | — | **PASS** | `bfe1113910a9dfd8c23a75c31d4e55b08bcc025a5ce51fe4cacc54dc4e1619ef` |
| 2d | Sketcher L-route handoff | GUIDED_CANTILEVER | REGRESSION | SCREENING_ONLY | **PASS** | `cf5db28f7d76fca509fa4ab1dff43eafca14b6f4838b24017ee31b0c54dff0ee` |
| 2d | Sketcher L-route handoff | 2D_BUNDLE | REGRESSION | SCREENING_ONLY | **PASS** | `08fb012fae2293d6b6170f9113c8fc4753261d5f5e179cc4dfb7b8d1dbed49da` |
| piperack | Nested U-loops wider than anchor span | GUIDED_CANTILEVER | REGRESSION | NOT_QUALIFIED | **PASS** | `66dd7f48a1cc95efd07bfba4d8e6df0720ac1f30902b91f36aa562651467877d` |
| piperack | Nested U-loops wider than anchor span | 2D_BUNDLE | REGRESSION | NOT_QUALIFIED | **PASS** | `4b9c59158275808fcf37b7c61e9836019cad12e7022498cd5318fe4df44437d6` |
| piperack | Vessel line with missing loads | GUIDED_CANTILEVER | REGRESSION | NOT_QUALIFIED | **PASS** | `05fdd18000bc2e34f9ce13fd98d316f6d48b0acf2d0590cff885af83d3a718a2` |
| piperack | Vessel line with missing loads | 2D_BUNDLE | REGRESSION | NOT_QUALIFIED | **PASS** | `87815dbba2373ae718965078a8a264c886d8ebb5c8ef551bec82a62fa000dda3` |
| piperack | Vessel line with over-limit loads | GUIDED_CANTILEVER | REGRESSION | FAILED | **PASS** | `d5d134813fc9105327b405d332e47379b9021e96759b65ff1118d24d12cae656` |
| piperack | Vessel line with over-limit loads | 2D_BUNDLE | REGRESSION | FAILED | **PASS** | `efdeb3f9441725a52a1039c9c0da92af4f414618cecfe2b29d5d8fb9f365e404` |

## Principal numerical comparisons

Each cell shows expected / actual. The JSON record has the remaining values at full precision.

| Case | Method | Force by axis (lbf) | Stress by axis (psi) | Required rack legs (ft) |
| --- | --- | --- | --- | --- |
| 2d-l | GUIDED_CANTILEVER | X 360.7423 / 360.7423, Y 68.4499 / 68.4499, Z 0.0000 / 0.0000 | X 8498.6082 / 8498.6082, Y 2443.3159 / 2443.3159, Z 0.0000 / 0.0000 | — |
| 2d-l | 2D_BUNDLE | X 468.9650 / 468.9650, Y 88.9849 / 88.9849, Z 0.0000 / 0.0000 | X 8498.6082 / 8498.6082, Y 2443.3159 / 2443.3159, Z 0.0000 / 0.0000 | — |
| 2d-z | GUIDED_CANTILEVER | X 259.2799 / 259.2799, Y 151.1660 / 151.1660, Z 0.0000 / 0.0000 | X 8361.3649 / 8361.3649, Y 3885.0214 / 3885.0214, Z 0.0000 / 0.0000 | — |
| 2d-z | 2D_BUNDLE | X 337.0639 / 337.0639, Y 196.5158 / 196.5158, Z 0.0000 / 0.0000 | X 8361.3649 / 8361.3649, Y 3885.0214 / 3885.0214, Z 0.0000 / 0.0000 | — |
| 2d-u | GUIDED_CANTILEVER | X 316.2032 / 316.2032, Y 13.3653 / 13.3653, Z 0.0000 / 0.0000 | X 6164.1924 / 6164.1924, Y 0.0000 / 0.0000, Z 0.0000 / 0.0000 | — |
| 2d-u | 2D_BUNDLE | X 411.0641 / 411.0641, Y 17.3748 / 17.3748, Z 0.0000 / 0.0000 | X 6164.1924 / 6164.1924, Y 0.0000 / 0.0000, Z 0.0000 / 0.0000 | — |
| 3d-l | GUIDED_CANTILEVER | X 68.4499 / 68.4499, Y 360.7423 / 360.7423, Z 0.0000 / 0.0000 | X 2443.3159 / 2443.3159, Y 8498.6082 / 8498.6082, Z 0.0000 / 0.0000 | — |
| 3d-l | 2D_BUNDLE | X 88.9849 / 88.9849, Y 468.9650 / 468.9650, Z 0.0000 / 0.0000 | X 2443.3159 / 2443.3159, Y 8498.6082 / 8498.6082, Z 0.0000 / 0.0000 | — |
| 3d-z | GUIDED_CANTILEVER | X 259.2799 / 259.2799, Y 0.0000 / 0.0000, Z 39.5630 / 39.5630 | X 7403.9875 / 7403.9875, Y 0.0000 / 0.0000, Z 1807.6141 / 1807.6141 | — |
| 3d-z | 2D_BUNDLE | X 337.0639 / 337.0639, Y 0.0000 / 0.0000, Z 51.4319 / 51.4319 | X 7403.9875 / 7403.9875, Y 0.0000 / 0.0000, Z 1807.6141 / 1807.6141 | — |
| 3d-u | GUIDED_CANTILEVER | X 197.8149 / 197.8149, Y 0.0000 / 0.0000, Z 0.0000 / 0.0000 | X 9038.0707 / 9038.0707, Y 0.0000 / 0.0000, Z 0.0000 / 0.0000 | — |
| 3d-u | 2D_BUNDLE | X 257.1593 / 257.1593, Y 0.0000 / 0.0000, Z 0.0000 / 0.0000 | X 9038.0707 / 9038.0707, Y 0.0000 / 0.0000, Z 0.0000 / 0.0000 | — |
| 3d-ten-leg | GUIDED_CANTILEVER | X 10.7759 / 10.7759, Y 4.2595 / 4.2595, Z 0.0889 / 0.0889 | X 1030.8515 / 1030.8515, Y 468.2907 / 468.2907, Z 11.4259 / 11.4259 | — |
| 3d-ten-leg | 2D_BUNDLE | X 14.0087 / 14.0087, Y 5.5373 / 5.5373, Z 0.1156 / 0.1156 | X 1030.8515 / 1030.8515, Y 468.2907 / 468.2907, Z 11.4259 / 11.4259 | — |
| rack-solo | GUIDED_CANTILEVER | — | — | L10 33.2663 / 33.2663 |
| rack-solo | 2D_BUNDLE | — | — | L10 43.2462 / 43.2462 |
| rack-nested | GUIDED_CANTILEVER | — | — | L10 33.2663 / 33.2663, L8 21.5116 / 21.5116, L4 9.1122 / 9.1122 |
| rack-nested | 2D_BUNDLE | — | — | L10 43.2462 / 43.2462, L8 27.9651 / 27.9651, L4 11.8458 / 11.8458 |
