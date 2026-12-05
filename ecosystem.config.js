// PM2 bilan serverda doimiy ishlatish:
//   npm i -g pm2
//   npm run build
//   pm2 start ecosystem.config.js && pm2 save && pm2 startup
module.exports = {
  apps: [
    {
      name: 'mx-suite',
      script: 'node_modules/next/dist/bin/next',
      args: 'start -p 3000',
      cwd: __dirname,
      instances: 1,
      autorestart: true,
      max_memory_restart: '700M',
      env: { NODE_ENV: 'production' },
    },
  ],
}
