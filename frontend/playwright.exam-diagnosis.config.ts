import { defineConfig } from '@playwright/test';
// --offline só fora do CI: localmente reaproveita o cache do Gradle; no CI o cache pode estar frio.
const offline = process.env.CI ? '' : ' --offline';
// Portas próprias (UI 5384, API 19184, controle 19185), fixas também em ExamDiagnosisBrowserFixture.
export default defineConfig({
  testDir: './e2e',
  testMatch: '**/exam-diagnosis.real.spec.ts',
  workers: 1,
  timeout: 90000,
  outputDir: 'test-results/exam-diagnosis',
  use: { baseURL: 'http://127.0.0.1:5384', browserName: 'chromium', trace: 'retain-on-failure' },
  webServer: [
    {
      command:
        process.platform === 'win32'
          ? `..\\backend\\gradlew.bat -p ../backend${offline} --no-daemon --console=plain examDiagnosisBrowserFixture`
          : `../backend/gradlew -p ../backend${offline} --no-daemon --console=plain examDiagnosisBrowserFixture`,
      // Prontidão pelo controle: ele só sobe depois do seed, e /ready não tem efeitos colaterais.
      url: 'http://127.0.0.1:19185/ready',
      timeout: 180000,
      reuseExistingServer: false,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 10000 },
    },
    {
      command: 'npx vite --host 127.0.0.1 --port 5384 --strictPort',
      env: { VITE_API_URL: 'http://127.0.0.1:19184' },
      url: 'http://127.0.0.1:5384',
      reuseExistingServer: false,
    },
  ],
});
