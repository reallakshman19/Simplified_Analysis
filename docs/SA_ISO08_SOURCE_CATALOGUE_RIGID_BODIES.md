# ISO08B.6 — original catalogue valve and weld-neck flange dry bodies

Original PTS source pin 622edddc88d560f0228f4f19c3757c55ec352f67. Actual original normal UI planner inserts synthetic catalogue GATE valve VALVE4-M25 (300mm, 25kg) and WELD NECK flange FLANGE4-M10 (100mm, 10kg) in separate centred 2000mm cantilevers. Actual original exchange writer, reimport and spatial-frame solver, explicit A106-B 114.3/6.02mm OD/WT, density7850, empty, uninsulated, 20°C isothermal and zero pressure. Original assumes centreline midpoint of body, warns local fitting stress unavailable. Original source exact typed body ports (VALVE_END_1/2, FLANGE_END_1/2), source catalogue ID, installed length, declared dry body mass.

Native default catalogue weights silently replaced original source in selected source member case. Gate valve previous actual 777.945226550N and tip −1.147382205mm; flange 366.213990850N and tip −0.584245421mm. Corrected source-member case bypasses only default source-body subtotal (including bolt/default process fill for that original body), and uses exact physical rigid link and dry mass once:
- Gate valve: original/native W513.165676550N, root My−513.165676550Nm, tip−0.740715737682mm, mass52.328336032194kg.
- WN flange: W397.595270850N, root My−397.595270850Nm, tip−0.613839970406mm, mass40.543434388922kg.

All four signed node DOFs for each source case match. Independent straight-pipe annulus mass plus declared midpoint body mass, signed global equilibrium and native checked physical gravity ledger. Body known and no invented bolt/cavity/insulation. Native default ordinary catalogue and bolt behavior unchanged, independently tested. Prefix SOURCE and sole exact bounded ports, matching source/current section, declared catalogue ID and positive body dry mass; missing body, missing catalogue, terminal/blind flange, nonempty fluid or insulation requiring cavity/envelope, pressure/thermal and live conflicts hold. User's actual catalogue provenance only synthetic controls here; no actual body COG, rotary inertia or local fitting/bolt/flange code qualification. Aggregate local code utilization withheld. No default changes, no merge, release or deployment.

53/53 focused regression, source and legacy default controls. Two actual hosted browser journeys added; hosted proof pending.
44f2930b6d54617b94353eee4fed15d7082f0e9a40b206bafc046e6f4286bd82  tests/fixtures/uxml/source-contact-reference/pts-exact-catalogue-valve-source-oracle.json
cfda8acde2ad71e987a59af1fb528032595eb41045fa7ea2c46f5e82c8e36234  tests/fixtures/uxml/source-contact-reference/pts-exact-catalogue-valve.uxml
37376f681a9948b35e8f7c0a896d72b97a095f4f2735f6feae0caec52e2f5825  tests/fixtures/uxml/source-contact-reference/pts-exact-catalogue-flange-source-oracle.json
e45c0028c6179b38997b59bc4cbb8e4dd7b6b1a023500ee1057b05030316ff2b  tests/fixtures/uxml/source-contact-reference/pts-exact-catalogue-flange.uxml
