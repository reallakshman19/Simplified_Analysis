# Pipe Solver validation record

**PASS** · 36/36 browser cases · 18/18 analytical comparisons

- **Input basis** [SIMULATED]
- **Source revision** c5be4df06b6ff8ce540bc89940f9a40269522a0f
- **Source SHA-256** b44854ce4fec9ae37f66a394d4eb5b0f56a4d4e7b732931326619251c1dad704
- **Reproduce** npm run benchmark:pipe-solver
- **Numerical tolerance** max(absolute, relative × |expected|) with absolute 1e-8 and relative 1e-9.

The [JSON record](pipe-solver-validation.json) contains case inputs, precision, units, and browser observations.

| Subtab | Configuration | Executed method | Case | Solver verdict | Test | Input SHA-256 |
| --- | --- | --- | --- | --- | --- | --- |
| workspace | RVM pipe and support | FLUOR | PRIMARY | — | **PASS** | `7f2618483d30bec3fbf7bd367933dbcf2e83b6f1d04abf59aeb4d80ddf424a88` |
| workspace | RVM pipe and support | 2D_BUNDLE | PRIMARY | — | **PASS** | `7f2618483d30bec3fbf7bd367933dbcf2e83b6f1d04abf59aeb4d80ddf424a88` |
| 2d | L-Shape | FLUOR | PRIMARY | SCREENING_ONLY | **PASS** | `1bb001e519f3dec9adde0180361c3d12893c2ff73e4f40b7cf22faf4b55d583b` |
| 2d | L-Shape | 2D_BUNDLE | PRIMARY | SCREENING_ONLY | **PASS** | `8696ee442c57d1774c9024517cb217f6be3832857dbbf62bfb9c5a12e56f43d7` |
| 2d | Z-Shape | FLUOR | PRIMARY | SCREENING_ONLY | **PASS** | `25772f16ee5793d95a626ba6c10bd85f8541060bcf4861e7f54b4425216c9e96` |
| 2d | Z-Shape | 2D_BUNDLE | PRIMARY | SCREENING_ONLY | **PASS** | `9ba285b1494cf4a5ca4c5c6f08816948b8d46ecacebda82f700d2c6cbd0311ba` |
| 2d | U-Loop | FLUOR | PRIMARY | SCREENING_ONLY | **PASS** | `6c8138f33ecf997b784d4c4a6f89fa700a299494e86cd720f9fe40dd9588822b` |
| 2d | U-Loop | 2D_BUNDLE | PRIMARY | SCREENING_ONLY | **PASS** | `bccc97c579df1dec49794185f9baa96ba7961b55061ed26501abcad819be4735` |
| 3d | L-bend | FLUOR | PRIMARY | SCREENING_ONLY | **PASS** | `a68d1ac4edc69695bb2cf21a4c61c4c6cd6ab678fd001b6b93615e4014d3f40a` |
| 3d | L-bend | 2D_BUNDLE | PRIMARY | SCREENING_ONLY | **PASS** | `e4935b7e74a50a3a8f8ba5d50bbbd04a9b64944087d4ddb263512a058f1d8094` |
| 3d | Z-offset | FLUOR | PRIMARY | SCREENING_ONLY | **PASS** | `cb8614fd79aa55cd3c941763e3bbc5422bbc5c696eee9e64651871c6cd9b1ca1` |
| 3d | Z-offset | 2D_BUNDLE | PRIMARY | SCREENING_ONLY | **PASS** | `67e81a3df7196ec3e14ae9ca3fd4704d6742dc4e4118b3b94a79bc0fe475ca0d` |
| 3d | U-Loop | FLUOR | PRIMARY | SCREENING_ONLY | **PASS** | `ac3200a0990275293bfa42702cab93ffc1b76ac0c91c65be3089eaf7c75f7ce9` |
| 3d | U-Loop | 2D_BUNDLE | PRIMARY | SCREENING_ONLY | **PASS** | `268d97494418ae29cafdb9e8f02998c874dc9aada8018d327057a748481729f9` |
| 3d | Ten-leg multiplane | FLUOR | PRIMARY | PASSED | **PASS** | `0ec3b91732bd3343b757f6246cab6ddbc87abac2b7676d1836bc633d66eb9d26` |
| 3d | Ten-leg multiplane | 2D_BUNDLE | PRIMARY | PASSED | **PASS** | `414a07438950c8e6198bdf0a591dcfe1f88c6f8568bbdd04ee79f4a2950e3d44` |
| piperack | Standalone U-loop | FLUOR | PRIMARY | PASSED | **PASS** | `4d3e987e677f723bb346fdbc3117ca5d583952fa64dbf64ccd9e9fe9e06378b8` |
| piperack | Standalone U-loop | 2D_BUNDLE | PRIMARY | PASSED | **PASS** | `aecea27002538b585d8521a354756fa658a018e4674f9e7a8f9b87bd229abdad` |
| piperack | Three nested U-loops | FLUOR | PRIMARY | PASSED | **PASS** | `7523c12006bd273547b1b684847745d0236cf7d7ebdc3ffa177e415374bd217e` |
| piperack | Three nested U-loops | 2D_BUNDLE | PRIMARY | PASSED | **PASS** | `c5b84328c31d30c39821508b783b6511844cb7a961423596d97de43afc124663` |
| config | NPS 8 Schedule 40 carbon steel | FLUOR | PRIMARY | — | **PASS** | `74d0fd112b0897b3667749dfb3c58f48e2ffb5a0d50ea945b3d8510144c35905` |
| config | NPS 8 Schedule 40 carbon steel | 2D_BUNDLE | PRIMARY | — | **PASS** | `74d0fd112b0897b3667749dfb3c58f48e2ffb5a0d50ea945b3d8510144c35905` |
| debug | 3D Ten-leg multiplane trace | FLUOR | PRIMARY | — | **PASS** | `682bb70dacc09c1ba955f8dcb9bdf9e6e6695faa92491f54873e73e68421153c` |
| debug | 3D Ten-leg multiplane trace | 2D_BUNDLE | PRIMARY | — | **PASS** | `682bb70dacc09c1ba955f8dcb9bdf9e6e6695faa92491f54873e73e68421153c` |
| 2d | U-Loop overstress | FLUOR | REGRESSION | FAILED | **PASS** | `e97abf6054d7cfa056a07595cf9db637d86ccb795c19999e47d8fca7785cbdac` |
| 2d | U-Loop overstress | 2D_BUNDLE | REGRESSION | FAILED | **PASS** | `dd80003ebf42706d2ab36d1805b64a139d59aa25477da7b87535fc9fad6cfcf1` |
| 2d | U-Loop width equals span | FLUOR | REGRESSION | — | **PASS** | `bfe1113910a9dfd8c23a75c31d4e55b08bcc025a5ce51fe4cacc54dc4e1619ef` |
| 2d | U-Loop width equals span | 2D_BUNDLE | REGRESSION | — | **PASS** | `bfe1113910a9dfd8c23a75c31d4e55b08bcc025a5ce51fe4cacc54dc4e1619ef` |
| 2d | Sketcher L-route handoff | FLUOR | REGRESSION | SCREENING_ONLY | **PASS** | `4c37c0eef0276331bd95519772c7e32cea925f7a113b4ad239c33581859c55d1` |
| 2d | Sketcher L-route handoff | 2D_BUNDLE | REGRESSION | SCREENING_ONLY | **PASS** | `08fb012fae2293d6b6170f9113c8fc4753261d5f5e179cc4dfb7b8d1dbed49da` |
| piperack | Nested U-loops wider than anchor span | FLUOR | REGRESSION | NOT_QUALIFIED | **PASS** | `e817e0b308753e30873fa884fdd58c9dac5e5b66b099af15b683dd73ebe88495` |
| piperack | Nested U-loops wider than anchor span | 2D_BUNDLE | REGRESSION | NOT_QUALIFIED | **PASS** | `4b9c59158275808fcf37b7c61e9836019cad12e7022498cd5318fe4df44437d6` |
| piperack | Vessel line with missing loads | FLUOR | REGRESSION | NOT_QUALIFIED | **PASS** | `f41b38c7b7de72c58ae7d05bb66a8f26bff6e6b3d6cf72b871f7952921714bfe` |
| piperack | Vessel line with missing loads | 2D_BUNDLE | REGRESSION | NOT_QUALIFIED | **PASS** | `87815dbba2373ae718965078a8a264c886d8ebb5c8ef551bec82a62fa000dda3` |
| piperack | Vessel line with over-limit loads | FLUOR | REGRESSION | FAILED | **PASS** | `623e479796ea6c16749702c955bc330c44fe693edaf819fb09704e2087c9fedb` |
| piperack | Vessel line with over-limit loads | 2D_BUNDLE | REGRESSION | FAILED | **PASS** | `efdeb3f9441725a52a1039c9c0da92af4f414618cecfe2b29d5d8fb9f365e404` |

## Principal numerical comparisons

Each cell shows expected / actual. The JSON record has the remaining values at full precision.

| Case | Method | Force by axis (lbf) | Stress by axis (psi) | Required rack legs (ft) |
| --- | --- | --- | --- | --- |
| 2d-l | FLUOR | X 360.7423 / 360.7423, Y 68.4499 / 68.4499, Z 0.0000 / 0.0000 | X 8498.6082 / 8498.6082, Y 2443.3159 / 2443.3159, Z 0.0000 / 0.0000 | — |
| 2d-l | 2D_BUNDLE | X 468.9650 / 468.9650, Y 88.9849 / 88.9849, Z 0.0000 / 0.0000 | X 8498.6082 / 8498.6082, Y 2443.3159 / 2443.3159, Z 0.0000 / 0.0000 | — |
| 2d-z | FLUOR | X 259.2799 / 259.2799, Y 302.3320 / 302.3320, Z 0.0000 / 0.0000 | X 8361.3649 / 8361.3649, Y 3885.0214 / 3885.0214, Z 0.0000 / 0.0000 | — |
| 2d-z | 2D_BUNDLE | X 337.0639 / 337.0639, Y 393.0316 / 393.0316, Z 0.0000 / 0.0000 | X 8361.3649 / 8361.3649, Y 3885.0214 / 3885.0214, Z 0.0000 / 0.0000 | — |
| 2d-u | FLUOR | X 316.2032 / 316.2032, Y 13.3653 / 13.3653, Z 0.0000 / 0.0000 | X 6164.1924 / 6164.1924, Y 0.0000 / 0.0000, Z 0.0000 / 0.0000 | — |
| 2d-u | 2D_BUNDLE | X 411.0641 / 411.0641, Y 17.3748 / 17.3748, Z 0.0000 / 0.0000 | X 6164.1924 / 6164.1924, Y 0.0000 / 0.0000, Z 0.0000 / 0.0000 | — |
| 3d-l | FLUOR | X 68.4499 / 68.4499, Y 360.7423 / 360.7423, Z 0.0000 / 0.0000 | X 2443.3159 / 2443.3159, Y 8498.6082 / 8498.6082, Z 0.0000 / 0.0000 | — |
| 3d-l | 2D_BUNDLE | X 88.9849 / 88.9849, Y 468.9650 / 468.9650, Z 0.0000 / 0.0000 | X 2443.3159 / 2443.3159, Y 8498.6082 / 8498.6082, Z 0.0000 / 0.0000 | — |
| 3d-z | FLUOR | X 259.2799 / 259.2799, Y 0.0000 / 0.0000, Z 39.5630 / 39.5630 | X 7403.9875 / 7403.9875, Y 0.0000 / 0.0000, Z 1807.6141 / 1807.6141 | — |
| 3d-z | 2D_BUNDLE | X 337.0639 / 337.0639, Y 0.0000 / 0.0000, Z 51.4319 / 51.4319 | X 7403.9875 / 7403.9875, Y 0.0000 / 0.0000, Z 1807.6141 / 1807.6141 | — |
| 3d-u | FLUOR | X 197.8149 / 197.8149, Y 0.0000 / 0.0000, Z 0.0000 / 0.0000 | X 9038.0707 / 9038.0707, Y 0.0000 / 0.0000, Z 0.0000 / 0.0000 | — |
| 3d-u | 2D_BUNDLE | X 257.1593 / 257.1593, Y 0.0000 / 0.0000, Z 0.0000 / 0.0000 | X 9038.0707 / 9038.0707, Y 0.0000 / 0.0000, Z 0.0000 / 0.0000 | — |
| 3d-ten-leg | FLUOR | X 10.7759 / 10.7759, Y 4.2595 / 4.2595, Z 0.0889 / 0.0889 | X 1030.8515 / 1030.8515, Y 468.2907 / 468.2907, Z 11.4259 / 11.4259 | — |
| 3d-ten-leg | 2D_BUNDLE | X 14.0087 / 14.0087, Y 5.5373 / 5.5373, Z 0.1156 / 0.1156 | X 1030.8515 / 1030.8515, Y 468.2907 / 468.2907, Z 11.4259 / 11.4259 | — |
| rack-solo | FLUOR | — | — | L10 33.2663 / 33.2663 |
| rack-solo | 2D_BUNDLE | — | — | L10 43.2462 / 43.2462 |
| rack-nested | FLUOR | — | — | L10 33.2663 / 33.2663, L8 21.5116 / 21.5116, L4 9.1122 / 9.1122 |
| rack-nested | 2D_BUNDLE | — | — | L10 43.2462 / 43.2462, L8 27.9651 / 27.9651, L4 11.8458 / 11.8458 |
