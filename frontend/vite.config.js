import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
// https://vitejs.dev/config/
export default defineConfig(function (_a) {
    var mode = _a.mode;
    var env = loadEnv(mode, '.', '');
    return {
        plugins: [react()],
        server: {
            host: '0.0.0.0',
            port: Number(env.VITE_PORT || 6801),
            open: true,
        },
        build: {
            outDir: 'dist',
            sourcemap: false,
        },
    };
});
