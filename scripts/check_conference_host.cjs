const {spawnSync}=require('node:child_process');
const result=spawnSync('docker',['version','--format','{{.Server.Version}}'],{encoding:'utf8',windowsHide:true});
console.log(JSON.stringify({
  application_version:require('../package.json').version,
  docker_available:result.status===0,
  media_url_configured:Boolean(process.env.AM_LIVEKIT_URL),
  media_credentials_configured:Boolean(process.env.AM_LIVEKIT_API_KEY&&process.env.AM_LIVEKIT_API_SECRET),
  settings_configuration_also_supported:true,
  deployment_guide:'deployment/company-calls/README.txt',
  deployment_generator:'deployment/company-calls/Generate-Deployment.ps1',
  required_public_endpoints:['media hostname (DNS only)','TURN hostname (DNS only)'],
  required_inbound_ports:['80/tcp','443/tcp','7881/tcp','3478/udp','50000-60000/udp']
},null,2));
