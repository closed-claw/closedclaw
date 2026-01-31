/**
 * ClosedClaw Vault - Encrypted Credential Storage
 */
interface Credential {
    provider: string;
    key: string;
    createdAt: number;
    updatedAt: number;
    metadata?: Record<string, string>;
}
interface VaultData {
    version: number;
    credentials: Credential[];
    metadata: {
        createdAt: number;
        lastModified: number;
    };
}
declare class Vault {
    private unlocked;
    private passphrase;
    private data;
    /**
     * Check if vault is initialized
     */
    isInitialized(): boolean;
    /**
     * Check if vault is currently unlocked
     */
    isUnlocked(): boolean;
    /**
     * Initialize a new vault with a passphrase
     */
    initialize(passphrase: string): void;
    /**
     * Unlock the vault with passphrase
     */
    unlock(passphrase: string): boolean;
    /**
     * Lock the vault
     */
    lock(): void;
    /**
     * Store a credential
     */
    storeCredential(provider: string, key: string, metadata?: Record<string, string>): void;
    /**
     * Get a credential by provider
     */
    getCredential(provider: string): Credential | null;
    /**
     * List all stored providers
     */
    listProviders(): string[];
    /**
     * Delete a credential
     */
    deleteCredential(provider: string): boolean;
    /**
     * Get all credentials (for injection into OpenClaw config)
     */
    getAllCredentials(): Credential[];
    /**
     * Export credentials as provider -> key map
     */
    exportAsMap(): Record<string, string>;
    /**
     * Change vault passphrase
     */
    changePassphrase(oldPassphrase: string, newPassphrase: string): boolean;
    private ensureUnlocked;
    private saveVault;
}
declare function getVault(): Vault;

/**
 * ClosedClaw Encryption Module
 * AES-256-GCM encryption for secure credential storage
 */
interface EncryptedPayload {
    version: number;
    iv: string;
    salt: string;
    data: string;
    tag: string;
}
/**
 * Derive encryption key from passphrase using scrypt
 */
declare function deriveKey(passphrase: string, salt: Buffer, keyLength?: number): Buffer;
/**
 * Encrypt data using AES-256-GCM
 */
declare function encrypt(data: string, passphrase: string): EncryptedPayload;
/**
 * Decrypt data using AES-256-GCM
 */
declare function decrypt(payload: EncryptedPayload, passphrase: string): string;

/**
 * ClosedClaw Configuration
 */
interface ClosedClawConfig {
    version: number;
    vault: {
        initialized: boolean;
        passphraseHash?: string;
        passphraseSalt?: string;
        verificationPayload?: string;
    };
    daemon: {
        port: number;
        host: string;
        autoStart: boolean;
        pidFile: string;
    };
    openclaw: {
        configPath: string;
        gatewayUrl: string;
        gatewayPort: number;
    };
}
declare function loadConfig(): ClosedClawConfig;
declare function saveConfig(config: ClosedClawConfig): void;

/**
 * ClosedClaw Daemon - Proxy Server
 * Intercepts requests to OpenClaw and injects credentials from vault
 */

interface DaemonStatus {
    running: boolean;
    pid?: number;
    port?: number;
    uptime?: number;
    startedAt?: number;
}
/**
 * Check if daemon is running
 */
declare function isDaemonRunning(): boolean;
/**
 * Get daemon status
 */
declare function getDaemonStatus(): DaemonStatus;
/**
 * Start the daemon
 */
declare function startDaemon(passphrase: string): Promise<void>;
/**
 * Stop the daemon
 */
declare function stopDaemon(): boolean;

export { type ClosedClawConfig, type Credential, type DaemonStatus, type EncryptedPayload, Vault, type VaultData, decrypt, deriveKey, encrypt, getDaemonStatus, getVault, isDaemonRunning, loadConfig, saveConfig, startDaemon, stopDaemon };
