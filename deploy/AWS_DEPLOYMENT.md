# Current AWS deployment

- URL: `https://3-108-34-26.sslip.io`
- AWS account: `205952664717`
- AWS profile: `my-new-account`
- Region / Availability Zone: `ap-south-1` / `ap-south-1a`
- EC2 instance: `i-0c94255eb4c059cf0` (`t3.small`, Ubuntu 24.04)
- Elastic IP: `3.108.34.26` (`eipalloc-08330d05a2cf32310`)
- Security group: `sg-0e6654907227d49f7`
- Remote application directory: `/opt/transferanywhere`
- Local SSH key: `C:\Users\reddy\.ssh\transferanywhere-aws-20260801`

`TURN_ENABLED=false`; coturn is stopped and removed, and its listener/allocation firewall rules are closed. Any retained TURN secret remains only in the owner-readable remote `.env` file and is not issued to browsers. Redis stores short-lived coordination state in its AOF-backed Docker volume; it never stores file contents. Caddy certificate data is held in its Docker volume and renews automatically, with the broadly compatible ISRG Root X1 chain preferred for older client trust stores.

Connect for maintenance:

```powershell
ssh -i "$env:USERPROFILE\.ssh\transferanywhere-aws-20260801" ubuntu@3.108.34.26
```

SSH ingress is restricted to the deployer's current public IPv4 address. If that address changes, update the security group's TCP/22 `/32` rule before connecting.

Inspect the stack on the server:

```bash
cd /opt/transferanywhere
sudo docker compose ps
sudo docker compose logs --tail=100 app caddy redis
```

`sslip.io` provides the current no-setup hostname. Replace it with a domain you control for a durable public launch; update `DOMAIN`, `PUBLIC_URL`, and `ALLOWED_ORIGINS` together before recreating the containers.

The current single-region `t3.small` host is appropriate only for MVP traffic and should not be treated as a high-availability deployment. For horizontal growth, use managed HA Redis and run application replicas behind a load balancer. Direct file payload does not traverse these instances.

The former `3.108.133.93` deployment belongs to the previous AWS account and was deliberately left untouched during migration. Decommission it only after DNS/cutover decisions and any rollback window are complete.
