// src/core/encryption.ts
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
  timingSafeEqual
} from "crypto";
var DEFAULT_CONFIG = {
  algorithm: "aes-256-gcm",
  keyLength: 32,
  ivLength: 16,
  saltLength: 32,
  tagLength: 16
};
function deriveKey(passphrase, salt, keyLength = DEFAULT_CONFIG.keyLength) {
  return scryptSync(passphrase, salt, keyLength, {
    N: 16384,
    // CPU/memory cost parameter
    r: 8,
    // Block size
    p: 1
    // Parallelization
  });
}
function encrypt(data, passphrase) {
  const salt = randomBytes(DEFAULT_CONFIG.saltLength);
  const iv = randomBytes(DEFAULT_CONFIG.ivLength);
  const key = deriveKey(passphrase, salt, DEFAULT_CONFIG.keyLength);
  const cipher = createCipheriv(DEFAULT_CONFIG.algorithm, key, iv, {
    authTagLength: DEFAULT_CONFIG.tagLength
  });
  const encrypted = Buffer.concat([
    cipher.update(data, "utf8"),
    cipher.final()
  ]);
  return {
    version: 1,
    iv: iv.toString("hex"),
    salt: salt.toString("hex"),
    data: encrypted.toString("hex"),
    tag: cipher.getAuthTag().toString("hex")
  };
}
function decrypt(payload, passphrase) {
  const salt = Buffer.from(payload.salt, "hex");
  const iv = Buffer.from(payload.iv, "hex");
  const encryptedData = Buffer.from(payload.data, "hex");
  const authTag = Buffer.from(payload.tag, "hex");
  const key = deriveKey(passphrase, salt, DEFAULT_CONFIG.keyLength);
  const decipher = createDecipheriv(DEFAULT_CONFIG.algorithm, key, iv, {
    authTagLength: DEFAULT_CONFIG.tagLength
  });
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([
    decipher.update(encryptedData),
    decipher.final()
  ]);
  return decrypted.toString("utf8");
}
function verifyPassphrase(payload, passphrase) {
  try {
    decrypt(payload, passphrase);
    return true;
  } catch {
    return false;
  }
}
function hashPassphrase(passphrase) {
  const salt = randomBytes(32);
  const hash = scryptSync(passphrase, salt, 64);
  return {
    hash: hash.toString("hex"),
    salt: salt.toString("hex")
  };
}
function verifyPassphraseHash(passphrase, storedHash, storedSalt) {
  const salt = Buffer.from(storedSalt, "hex");
  const expectedHash = Buffer.from(storedHash, "hex");
  const actualHash = scryptSync(passphrase, salt, 64);
  return timingSafeEqual(expectedHash, actualHash);
}

// src/core/config.ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";
var DEFAULT_CONFIG2 = {
  version: 1,
  vault: {
    initialized: false
  },
  daemon: {
    port: 3847,
    // CLAW on phone keypad
    host: "127.0.0.1",
    autoStart: false,
    pidFile: "closedclaw.pid"
  },
  openclaw: {
    configPath: join(homedir(), ".openclaw", "openclaw.json"),
    gatewayUrl: "http://127.0.0.1",
    gatewayPort: 3e3
  }
};
function getConfigDir() {
  const dir = join(homedir(), ".closedclaw");
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true, mode: 448 });
  }
  return dir;
}
function getConfigPath() {
  return join(getConfigDir(), "config.json");
}
function getVaultPath() {
  return join(getConfigDir(), "vault.enc");
}
function loadConfig() {
  const configPath = getConfigPath();
  if (!existsSync(configPath)) {
    return { ...DEFAULT_CONFIG2 };
  }
  try {
    const content = readFileSync(configPath, "utf8");
    const loaded = JSON.parse(content);
    return { ...DEFAULT_CONFIG2, ...loaded };
  } catch {
    return { ...DEFAULT_CONFIG2 };
  }
}
function saveConfig(config) {
  const configPath = getConfigPath();
  writeFileSync(configPath, JSON.stringify(config, null, 2), {
    mode: 384
    // Only owner can read/write
  });
}
function isVaultInitialized() {
  const config = loadConfig();
  return config.vault.initialized && existsSync(getVaultPath());
}

// src/vault/vault.ts
import { existsSync as existsSync2, readFileSync as readFileSync2, writeFileSync as writeFileSync2 } from "fs";
var VERIFICATION_VALUE = "CLOSEDCLAW_VAULT_OK";
var Vault = class {
  unlocked = false;
  passphrase = null;
  data = null;
  /**
   * Check if vault is initialized
   */
  isInitialized() {
    const config = loadConfig();
    return config.vault.initialized && existsSync2(getVaultPath());
  }
  /**
   * Check if vault is currently unlocked
   */
  isUnlocked() {
    return this.unlocked && this.data !== null;
  }
  /**
   * Initialize a new vault with a passphrase
   */
  initialize(passphrase) {
    if (this.isInitialized()) {
      throw new Error("Vault is already initialized. Use reset() to reinitialize.");
    }
    const now = Date.now();
    const vaultData = {
      version: 1,
      credentials: [],
      metadata: {
        createdAt: now,
        lastModified: now
      }
    };
    const encrypted = encrypt(JSON.stringify(vaultData), passphrase);
    writeFileSync2(getVaultPath(), JSON.stringify(encrypted), {
      mode: 384
    });
    const verificationPayload = encrypt(VERIFICATION_VALUE, passphrase);
    const { hash, salt } = hashPassphrase(passphrase);
    const config = loadConfig();
    config.vault.initialized = true;
    config.vault.passphraseHash = hash;
    config.vault.passphraseSalt = salt;
    config.vault.verificationPayload = JSON.stringify(verificationPayload);
    saveConfig(config);
    this.passphrase = passphrase;
    this.data = vaultData;
    this.unlocked = true;
  }
  /**
   * Unlock the vault with passphrase
   */
  unlock(passphrase) {
    if (!this.isInitialized()) {
      throw new Error("Vault is not initialized. Call initialize() first.");
    }
    const config = loadConfig();
    if (config.vault.passphraseHash && config.vault.passphraseSalt) {
      if (!verifyPassphraseHash(passphrase, config.vault.passphraseHash, config.vault.passphraseSalt)) {
        return false;
      }
    }
    if (config.vault.verificationPayload) {
      const payload = JSON.parse(config.vault.verificationPayload);
      if (!verifyPassphrase(payload, passphrase)) {
        return false;
      }
    }
    try {
      const encryptedContent = readFileSync2(getVaultPath(), "utf8");
      const payload = JSON.parse(encryptedContent);
      const decrypted = decrypt(payload, passphrase);
      this.data = JSON.parse(decrypted);
      this.passphrase = passphrase;
      this.unlocked = true;
      return true;
    } catch {
      return false;
    }
  }
  /**
   * Lock the vault
   */
  lock() {
    this.unlocked = false;
    this.passphrase = null;
    this.data = null;
  }
  /**
   * Store a credential
   */
  storeCredential(provider, key, metadata) {
    this.ensureUnlocked();
    const now = Date.now();
    const existing = this.data.credentials.find((c) => c.provider === provider);
    if (existing) {
      existing.key = key;
      existing.updatedAt = now;
      existing.metadata = metadata;
    } else {
      this.data.credentials.push({
        provider,
        key,
        createdAt: now,
        updatedAt: now,
        metadata
      });
    }
    this.data.metadata.lastModified = now;
    this.saveVault();
  }
  /**
   * Get a credential by provider
   */
  getCredential(provider) {
    this.ensureUnlocked();
    return this.data.credentials.find((c) => c.provider === provider) ?? null;
  }
  /**
   * List all stored providers
   */
  listProviders() {
    this.ensureUnlocked();
    return this.data.credentials.map((c) => c.provider);
  }
  /**
   * Delete a credential
   */
  deleteCredential(provider) {
    this.ensureUnlocked();
    const index = this.data.credentials.findIndex((c) => c.provider === provider);
    if (index === -1) return false;
    this.data.credentials.splice(index, 1);
    this.data.metadata.lastModified = Date.now();
    this.saveVault();
    return true;
  }
  /**
   * Get all credentials (for injection into OpenClaw config)
   */
  getAllCredentials() {
    this.ensureUnlocked();
    return [...this.data.credentials];
  }
  /**
   * Export credentials as provider -> key map
   */
  exportAsMap() {
    this.ensureUnlocked();
    const map = {};
    for (const cred of this.data.credentials) {
      map[cred.provider] = cred.key;
    }
    return map;
  }
  /**
   * Change vault passphrase
   */
  changePassphrase(oldPassphrase, newPassphrase) {
    if (!this.unlock(oldPassphrase)) {
      return false;
    }
    const encrypted = encrypt(JSON.stringify(this.data), newPassphrase);
    writeFileSync2(getVaultPath(), JSON.stringify(encrypted), {
      mode: 384
    });
    const verificationPayload = encrypt(VERIFICATION_VALUE, newPassphrase);
    const { hash, salt } = hashPassphrase(newPassphrase);
    const config = loadConfig();
    config.vault.passphraseHash = hash;
    config.vault.passphraseSalt = salt;
    config.vault.verificationPayload = JSON.stringify(verificationPayload);
    saveConfig(config);
    this.passphrase = newPassphrase;
    return true;
  }
  ensureUnlocked() {
    if (!this.unlocked || !this.data) {
      throw new Error("Vault is locked. Call unlock() first.");
    }
  }
  saveVault() {
    if (!this.passphrase || !this.data) return;
    const encrypted = encrypt(JSON.stringify(this.data), this.passphrase);
    writeFileSync2(getVaultPath(), JSON.stringify(encrypted), {
      mode: 384
    });
  }
};
var vaultInstance = null;
function getVault() {
  if (!vaultInstance) {
    vaultInstance = new Vault();
  }
  return vaultInstance;
}

// src/daemon/server.ts
import http from "http";
import httpProxy from "http-proxy";
import { existsSync as existsSync3, readFileSync as readFileSync3, writeFileSync as writeFileSync3, unlinkSync } from "fs";
import { join as join2 } from "path";
function getPidFilePath() {
  const config = loadConfig();
  return join2(getConfigDir(), config.daemon.pidFile);
}
function isDaemonRunning() {
  const pidPath = getPidFilePath();
  if (!existsSync3(pidPath)) return false;
  try {
    const pid = parseInt(readFileSync3(pidPath, "utf8"), 10);
    process.kill(pid, 0);
    return true;
  } catch {
    try {
      unlinkSync(pidPath);
    } catch {
    }
    return false;
  }
}
function getDaemonStatus() {
  if (!isDaemonRunning()) {
    return { running: false };
  }
  const pidPath = getPidFilePath();
  const pid = parseInt(readFileSync3(pidPath, "utf8"), 10);
  const config = loadConfig();
  return {
    running: true,
    pid,
    port: config.daemon.port
  };
}
function createProxyServer(passphrase) {
  const config = loadConfig();
  const vault = getVault();
  if (!vault.isInitialized()) {
    throw new Error('Vault is not initialized. Run "closedclaw init" first.');
  }
  if (!vault.unlock(passphrase)) {
    throw new Error("Invalid passphrase. Could not unlock vault.");
  }
  const proxy = httpProxy.createProxyServer({
    target: `${config.openclaw.gatewayUrl}:${config.openclaw.gatewayPort}`,
    changeOrigin: true
  });
  proxy.on("error", (err, _req, res) => {
    console.error("[ClosedClaw] Proxy error:", err.message);
    if (res instanceof http.ServerResponse && !res.headersSent) {
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Proxy error", message: err.message }));
    }
  });
  const server = http.createServer((req, res) => {
    if (req.url === "/_closedclaw/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        status: "ok",
        version: "0.1.0",
        vault: {
          initialized: vault.isInitialized(),
          unlocked: vault.isUnlocked(),
          providers: vault.listProviders().length
        }
      }));
      return;
    }
    if (req.url === "/_closedclaw/credentials") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        providers: vault.listProviders()
      }));
      return;
    }
    proxy.web(req, res);
  });
  server.on("upgrade", (req, socket, head) => {
    proxy.ws(req, socket, head);
  });
  return server;
}
async function startDaemon(passphrase) {
  if (isDaemonRunning()) {
    throw new Error("Daemon is already running");
  }
  const config = loadConfig();
  const server = createProxyServer(passphrase);
  return new Promise((resolve, reject) => {
    server.listen(config.daemon.port, config.daemon.host, () => {
      writeFileSync3(getPidFilePath(), process.pid.toString(), { mode: 384 });
      console.log(`[ClosedClaw] Daemon started on ${config.daemon.host}:${config.daemon.port}`);
      console.log(`[ClosedClaw] Proxying to OpenClaw at ${config.openclaw.gatewayUrl}:${config.openclaw.gatewayPort}`);
      resolve();
    });
    server.on("error", (err) => {
      reject(err);
    });
  });
}
function stopDaemon() {
  const pidPath = getPidFilePath();
  if (!existsSync3(pidPath)) {
    return false;
  }
  try {
    const pid = parseInt(readFileSync3(pidPath, "utf8"), 10);
    process.kill(pid, "SIGTERM");
    unlinkSync(pidPath);
    return true;
  } catch {
    try {
      unlinkSync(pidPath);
    } catch {
    }
    return false;
  }
}

export {
  deriveKey,
  encrypt,
  decrypt,
  loadConfig,
  saveConfig,
  isVaultInitialized,
  Vault,
  getVault,
  isDaemonRunning,
  getDaemonStatus,
  startDaemon,
  stopDaemon
};
//# sourceMappingURL=chunk-NVT4EBXQ.js.map