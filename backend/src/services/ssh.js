const { NodeSSH } = require('node-ssh');
const path = require('path');

class SSHManager {
  constructor() {
    this.connections = new Map(); // serverId -> ssh instance
  }

  async getConnection(server) {
    const existing = this.connections.get(server.id);
    if (existing) {
      try {
        await existing.execCommand('echo ok');
        return existing;
      } catch {
        this.connections.delete(server.id);
      }
    }

    const ssh = new NodeSSH();
    const config = {
      host: server.ip_address,
      port: server.ssh_port || 22,
      username: server.ssh_user || 'root',
      readyTimeout: 10000
    };

    if (server.ssh_key_path) {
      config.privateKeyPath = server.ssh_key_path;
    } else if (server.ssh_password) {
      config.password = server.ssh_password;
    }

    await ssh.connect(config);
    this.connections.set(server.id, ssh);
    return ssh;
  }

  async disconnect(serverId) {
    const conn = this.connections.get(serverId);
    if (conn) {
      conn.dispose();
      this.connections.delete(serverId);
    }
  }

  async execCommand(server, command) {
    const ssh = await this.getConnection(server);
    const result = await ssh.execCommand(command);
    return result;
  }

  // Minecraft-specific commands
  async getMinecraftStatus(server) {
    const mcDir = server.minecraft_dir || '/opt/minecraft';
    const result = await this.execCommand(server, 
      `screen -list | grep -q minecraft && echo "running" || echo "stopped"`
    );
    return result.stdout.trim();
  }

  async startMinecraft(server) {
    const mcDir = server.minecraft_dir || '/opt/minecraft';
    const maxRam = server.max_ram || '2G';
    const result = await this.execCommand(server, `
      cd ${mcDir} && \
      screen -dmS minecraft java -Xmx${maxRam} -Xms512M \
        -XX:+UseG1GC -XX:+ParallelRefProcEnabled \
        -XX:MaxGCPauseMillis=200 \
        -jar server.jar nogui
    `);
    return result;
  }

  async stopMinecraft(server) {
    const result = await this.execCommand(server,
      `screen -S minecraft -X stuff "stop\n"`
    );
    return result;
  }

  async restartMinecraft(server) {
    await this.stopMinecraft(server);
    await new Promise(r => setTimeout(r, 3000));
    return this.startMinecraft(server);
  }

  async sendConsoleCommand(server, command) {
    const result = await this.execCommand(server,
      `screen -S minecraft -X stuff "${command}\n"`
    );
    return result;
  }

  // Ambil log terbaru
  async getRecentLogs(server, lines = 100) {
    const mcDir = server.minecraft_dir || '/opt/minecraft';
    const result = await this.execCommand(server,
      `tail -n ${lines} ${mcDir}/logs/latest.log 2>/dev/null || echo "Log tidak ditemukan"`
    );
    return result.stdout;
  }

  // Stream log via callback
  async streamLogs(server, onData) {
    const ssh = await this.getConnection(server);
    const mcDir = server.minecraft_dir || '/opt/minecraft';

    ssh.connection.exec(`tail -f ${mcDir}/logs/latest.log`, (err, stream) => {
      if (err) { onData({ error: err.message }); return; }
      stream.on('data', data => onData({ type: 'log', data: data.toString() }));
      stream.stderr.on('data', data => onData({ type: 'error', data: data.toString() }));
      stream.on('close', () => onData({ type: 'close' }));
    });
  }

  // Resource usage via SSH
  async getResourceUsage(server) {
    const result = await this.execCommand(server, `
      echo "cpu:$(top -bn1 | grep '%Cpu' | awk '{print $2}')"
      echo "mem:$(free -m | awk 'NR==2{printf "%s/%s", $3, $2}')"
      echo "disk:$(df -h / | awk 'NR==2{printf "%s/%s", $3, $2}')"
      echo "players:$(screen -S minecraft -p 0 -X hardcopy /tmp/mc.txt 2>/dev/null; grep -o '[0-9]* players' /tmp/mc.txt 2>/dev/null | head -1 || echo '0 players')"
    `);
    const lines = result.stdout.split('\n');
    const parsed = {};
    lines.forEach(l => {
      const [k, v] = l.split(':');
      if (k && v) parsed[k.trim()] = v.trim();
    });
    return parsed;
  }

  // File operations
  async listFiles(server, dirPath) {
    const result = await this.execCommand(server,
      `ls -la --time-style=+"%Y-%m-%d %H:%M" "${dirPath}" 2>&1 | tail -n +2`
    );
    return result.stdout;
  }

  async readFile(server, filePath) {
    const result = await this.execCommand(server, `cat "${filePath}" 2>&1`);
    if (result.stderr) throw new Error(result.stderr);
    return result.stdout;
  }

  async writeFile(server, filePath, content) {
    const ssh = await this.getConnection(server);
    const tmpPath = `/tmp/mcpanel_${Date.now()}.tmp`;
    await ssh.execCommand(`cat > "${tmpPath}" << 'MCPANELEOF'\n${content}\nMCPANELEOF`);
    const result = await ssh.execCommand(`mv "${tmpPath}" "${filePath}"`);
    return result;
  }

  async uploadFile(server, localPath, remotePath) {
    const ssh = await this.getConnection(server);
    await ssh.putFile(localPath, remotePath);
  }

  async deleteFile(server, filePath) {
    const result = await this.execCommand(server, `rm -rf "${filePath}"`);
    return result;
  }

  // Backup operations
  async createBackupSSH(server, backupDir) {
    const mcDir = server.minecraft_dir || '/opt/minecraft';
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `backup-${server.name}-${timestamp}.tar.gz`;
    const remotePath = `${backupDir}/${filename}`;

    const result = await this.execCommand(server, `
      mkdir -p ${backupDir} && \
      tar -czf "${remotePath}" -C "$(dirname ${mcDir})" "$(basename ${mcDir})" && \
      echo "size:$(stat -c%s "${remotePath}")"
    `);

    const sizeMatch = result.stdout.match(/size:(\d+)/);
    return {
      filename,
      remotePath,
      size: sizeMatch ? parseInt(sizeMatch[1]) : 0
    };
  }

  async downloadBackup(server, remotePath, localPath) {
    const ssh = await this.getConnection(server);
    await ssh.getFile(localPath, remotePath);
  }
}

module.exports = new SSHManager();
