import {defineConfig,devices} from '@playwright/test';
// Dedicated static-build, paired-runner performance qualification. No extra
// dev server or parallel browser competes for the measured runner.
export default defineConfig({testDir:'./performance',fullyParallel:false,workers:1,retries:0,reporter:'html',use:{trace:'off',screenshot:'only-on-failure',...devices['Desktop Chrome'],channel:'chromium'},projects:[{name:'chromium'}]});
