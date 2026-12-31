Easy Commercial 2.0.8 — self-hosted company calls

The app integration is in Settings > Company calls. The conference starter
approves each participant before the app issues a short-lived room token.
The API secret stays on the Easy Commercial server.

MEDIA HOST
Use a Linux VM with a reachable public IP, either on your own network with
port forwarding or on a server you control. Docker is required by the
official LiveKit production deployment generator. Docker Desktop alone
behind a Cloudflare HTTP tunnel does not provide public WebRTC connectivity.

The existing offers.yasserdiab.site tunnel can continue serving the app.
Choose two separate DNS-only (not Cloudflare-proxied) hostnames, for example:
  media.yasserdiab.site -> the media host public IP
  turn.yasserdiab.site  -> the same media host public IP

Required inbound ports on that host, following LiveKit's official VM setup:
  TCP 80, 443, 7881
  UDP 3478, 50000-60000
The generator supplies Caddy, TLS certificates, TURN, Redis and LiveKit.
Do not expose Redis or the internal LiveKit signaling port to the internet.

GENERATE THE DEPLOYMENT
1. On a development computer with Docker, run Generate-Deployment.ps1.
2. In the official generator select the media and TURN hostnames above.
3. Use its generated cloud-init or init_script.sh on the chosen Linux VM.
4. Keep the generated API key and secret private. The generated output is
   excluded from source control by this directory's .gitignore.
5. In Easy Commercial > Settings > Company calls enter:
     Media server URL: wss://media.yasserdiab.site
     API key:         the generated LiveKit API key
     API secret:      the generated LiveKit secret
6. Save settings and run Test connection.
7. Test one caller on the office connection and another on mobile data.
   Verify Allow/Reject, microphone, camera, Leave, Rejoin, and End for everyone.

Alternatively configure the app server environment:
  AM_LIVEKIT_URL
  AM_LIVEKIT_API_KEY
  AM_LIVEKIT_API_SECRET
Environment values take precedence over values saved in Settings.

CHECKS AND OPERATION
Run: node scripts/check_conference_host.cjs
Run the official media host logs/health checks after deployment.
No conference recording is enabled. The app stores admission and call
metadata, and the media server transports the live audio/video.
Video editing in chat creates trimmed files locally before uploading them.

Official deployment instructions:
https://docs.livekit.io/transport/self-hosting/vm/
https://docs.livekit.io/transport/self-hosting/ports-firewall/

The app version remains 2.0.8. This setup does not migrate or replace the
company database and does not modify the existing Cloudflare tunnel.
