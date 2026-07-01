const axios = require('axios');
const https = require('https');

class ProxmoxService {
  constructor() {
    this.host = process.env.PROXMOX_HOST;
    this.port = process.env.PROXMOX_PORT || 8006;
    this.user = process.env.PROXMOX_USER || 'root@pam';
    this.password = process.env.PROXMOX_PASSWORD;
    this.node = process.env.PROXMOX_NODE || 'pve';
    this.verifySsl = process.env.PROXMOX_VERIFY_SSL !== 'false';
    this.ticket = null;
    this.csrfToken = null;
    this.ticketExpiry = null;

    this.client = axios.create({
      baseURL: `https://${this.host}:${this.port}/api2/json`,
      httpsAgent: new https.Agent({ rejectUnauthorized: this.verifySsl }),
      timeout: 15000
    });
  }

  async authenticate() {
    // Reuse ticket jika masih valid (< 1.5 jam)
    if (this.ticket && this.ticketExpiry && Date.now() < this.ticketExpiry) return;

    const res = await this.client.post('/access/ticket', null, {
      params: { username: this.user, password: this.password }
    });

    this.ticket = res.data.data.ticket;
    this.csrfToken = res.data.data.CSRFPreventionToken;
    this.ticketExpiry = Date.now() + 90 * 60 * 1000; // 1.5 jam

    this.client.defaults.headers['Cookie'] = `PVEAuthCookie=${this.ticket}`;
    this.client.defaults.headers['CSRFPreventionToken'] = this.csrfToken;
  }

  async request(method, path, data = null) {
    await this.authenticate();
    const res = await this.client.request({
      method,
      url: path,
      data: data || undefined,
      params: method === 'GET' ? data : undefined
    });
    return res.data.data;
  }

  // Node resources
  async getNodeStatus(node = this.node) {
    return this.request('GET', `/nodes/${node}/status`);
  }

  async getNodeRRD(node = this.node, timeframe = 'hour') {
    return this.request('GET', `/nodes/${node}/rrddata`, { timeframe, cf: 'AVERAGE' });
  }

  // VM / LXC operations
  async getVMStatus(vmid, type = 'lxc', node = this.node) {
    return this.request('GET', `/nodes/${node}/${type}/${vmid}/status/current`);
  }

  async startVM(vmid, type = 'lxc', node = this.node) {
    return this.request('POST', `/nodes/${node}/${type}/${vmid}/status/start`);
  }

  async stopVM(vmid, type = 'lxc', node = this.node) {
    return this.request('POST', `/nodes/${node}/${type}/${vmid}/status/stop`);
  }

  async rebootVM(vmid, type = 'lxc', node = this.node) {
    return this.request('POST', `/nodes/${node}/${type}/${vmid}/status/reboot`);
  }

  async getVMRRD(vmid, type = 'lxc', node = this.node, timeframe = 'hour') {
    return this.request('GET', `/nodes/${node}/${type}/${vmid}/rrddata`, {
      timeframe,
      cf: 'AVERAGE'
    });
  }

  async listVMs(node = this.node) {
    const [lxcs, vms] = await Promise.allSettled([
      this.request('GET', `/nodes/${node}/lxc`),
      this.request('GET', `/nodes/${node}/qemu`)
    ]);

    const result = [];
    if (lxcs.status === 'fulfilled') {
      result.push(...(lxcs.value || []).map(v => ({ ...v, type: 'lxc' })));
    }
    if (vms.status === 'fulfilled') {
      result.push(...(vms.value || []).map(v => ({ ...v, type: 'qemu' })));
    }
    return result;
  }

  // Backup via Proxmox
  async createBackup(vmid, type = 'lxc', node = this.node, storage = 'local') {
    return this.request('POST', `/nodes/${node}/vzdump`, {
      vmid,
      storage,
      compress: 'zstd',
      mode: 'snapshot'
    });
  }

  async listBackups(storage = 'local', node = this.node) {
    return this.request('GET', `/nodes/${node}/storage/${storage}/content`, {
      content: 'backup'
    });
  }
}

module.exports = new ProxmoxService();
