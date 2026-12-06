# Thermal-only load-case reconciliation (SELF_REVIEW)

At d42defea the THERMAL cases in BM-05 and BM-06 implicitly removed N39's 500 N operating Y load by replacing the entire nodeOverrides map. The new field-level inheritance preserves omitted fields. THERMAL now explicitly sets N39.loads.y=0, while retaining N26 movement and N18 spring. This restores the original thermal-only physical case. No expected result was modified. The intermediate deviation was 500 N in nozzle Y force and 60,000 N mm in transferred Z moment (120 mm lever arm). Operating cases retain the 500 N load.
