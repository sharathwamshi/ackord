-- Apply to an existing Ackord database to enable organization SMTP settings.
USE `ackord`;

CREATE TABLE IF NOT EXISTS smtp_configurations (
    tenant_id INTEGER NOT NULL,
    host VARCHAR(255) NOT NULL,
    port INTEGER NOT NULL DEFAULT 587,
    username VARCHAR(255),
    password_encrypted TEXT,
    from_address VARCHAR(255) NOT NULL,
    security VARCHAR(12) NOT NULL DEFAULT 'starttls',
    created_at DATETIME,
    updated_at DATETIME,
    PRIMARY KEY (tenant_id),
    FOREIGN KEY (tenant_id) REFERENCES tenants (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
