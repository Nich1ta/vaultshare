-- VaultShare database schema

CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(20) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    login_key_hash VARCHAR(255) NOT NULL,
    public_key TEXT NOT NULL,
    encrypted_private_key TEXT NOT NULL,
    key_salt VARCHAR(64) NOT NULL,
    recovery_key_hash VARCHAR(255) NULL,
    recovery_encrypted_private_key TEXT NULL,
    token_version INT NOT NULL DEFAULT 0,
    storage_used BIGINT NOT NULL DEFAULT 0,
    storage_limit BIGINT NOT NULL DEFAULT 10737418240,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS folders (
    id VARCHAR(20) PRIMARY KEY,
    owner_id VARCHAR(20) NOT NULL,
    parent_id VARCHAR(20) NULL,
    encrypted_name TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY (parent_id) REFERENCES folders (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS `groups` (
    id VARCHAR(20) PRIMARY KEY,
    owner_id VARCHAR(20) NOT NULL,
    encrypted_name TEXT NOT NULL,
    key_version INT NOT NULL DEFAULT 1,
    needs_rotation BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS group_members (
    group_id VARCHAR(20) NOT NULL,
    user_id VARCHAR(20) NOT NULL,
    role ENUM(
        'owner',
        'admin',
        'member',
        'read-only'
    ) NOT NULL,
    status ENUM('active', 'pending_key') NOT NULL,
    encrypted_group_key TEXT NULL,
    joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (group_id, user_id),
    FOREIGN KEY (group_id) REFERENCES `groups` (id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS invites (
    id VARCHAR(20) PRIMARY KEY,
    group_id VARCHAR(20) NOT NULL,
    invited_by VARCHAR(20) NOT NULL,
    email VARCHAR(255) NOT NULL,
    role ENUM(
        'admin',
        'member',
        'read-only'
    ) NOT NULL,
    expires_at DATETIME NOT NULL,
    used_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (group_id) REFERENCES `groups` (id) ON DELETE CASCADE,
    FOREIGN KEY (invited_by) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS files (
    id VARCHAR(20) PRIMARY KEY,
    owner_id VARCHAR(20) NOT NULL,
    folder_id VARCHAR(20) NULL,
    group_id VARCHAR(20) NULL,
    encrypted_name TEXT NOT NULL,
    encrypted_tags TEXT NULL,
    encrypted_expiry VARCHAR(255) NULL,
    mime_type VARCHAR(100) NOT NULL,
    size BIGINT NOT NULL,
    iv VARCHAR(64) NOT NULL,
    encrypted_key TEXT NOT NULL,
    sha256 CHAR(64) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY (folder_id) REFERENCES folders (id) ON DELETE CASCADE,
    FOREIGN KEY (group_id) REFERENCES `groups` (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS favorites (
    user_id VARCHAR(20) NOT NULL,
    file_id VARCHAR(20) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (user_id, file_id),
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY (file_id) REFERENCES files (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS activity (
    id VARCHAR(20) PRIMARY KEY,
    group_id VARCHAR(20) NOT NULL,
    actor_id VARCHAR(20) NULL,
    action ENUM(
        'group_created',
        'member_joined',
        'member_left',
        'member_removed',
        'role_changed',
        'key_sent',
        'key_rotated',
        'file_uploaded',
        'file_deleted',
        'ownership_transferred'
    ) NOT NULL,
    details JSON NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    FOREIGN KEY (group_id) REFERENCES `groups` (id) ON DELETE CASCADE,
    FOREIGN KEY (actor_id) REFERENCES users (id) ON DELETE SET NULL,
    INDEX (group_id, created_at)
);

CREATE TABLE IF NOT EXISTS security_events (
    id VARCHAR(20) PRIMARY KEY,
    user_id VARCHAR(20) NOT NULL,
    action ENUM(
        'account_created',
        'login',
        'login_failed',
        'password_changed',
        'password_reset',
        'recovery_failed',
        'logout_all'
    ) NOT NULL,
    device VARCHAR(50) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    INDEX (user_id, created_at)
);
