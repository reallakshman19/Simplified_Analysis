import {defineConfig,devices} from '@playwright/test';
// Separate from SK19: one sequential browser pair on a single runner.
export default defineConfig({testDir:'./performance-sm09',testMatch:'**/*.spec.js',fullyParallel:false,workers:1,retries:0,reporter:'html',use:{trace:'off',screenshot:'only-on-failure',...devices['Desktop Chrome'],channel:'chromium'},projects:[{name:'chromium'}]});
