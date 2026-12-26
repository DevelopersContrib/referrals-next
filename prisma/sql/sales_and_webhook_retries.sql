-- Sales rewards (POST /v1/sales), one-at-a-time rewards and webhook retries.
-- Four new tables; nothing existing is changed. Generated from prisma/schema.prisma.
-- InnoDB on purpose: the code relies on its row locks (older tables here are MyISAM).
-- Run on the live database 2026-12-26 with Maida's OK. Safe to run again.

-- CreateTable
CREATE TABLE IF NOT EXISTS `campaign_sale_goals` (
    `campaign_id` INTEGER NOT NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    PRIMARY KEY (`campaign_id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE IF NOT EXISTS `reward_locks` (
    `participant_id` INTEGER NOT NULL,

    PRIMARY KEY (`participant_id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE IF NOT EXISTS `campaign_sales` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `campaign_id` INTEGER NOT NULL,
    `order_id` VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL, -- exact match: "A1" and "a1" are different orders
    `referrer_id` INTEGER NOT NULL,
    `buyer_id` INTEGER NULL,
    `amount` DECIMAL(12, 2) NULL,
    `currency` VARCHAR(3) NULL,
    `reward_id` INTEGER NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `idx_campaign_sales_referrer`(`referrer_id`),
    UNIQUE INDEX `uniq_campaign_sales_order`(`campaign_id`, `order_id`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE IF NOT EXISTS `webhook_deliveries` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `webhook_id` INTEGER NOT NULL,
    `member_id` INTEGER NOT NULL,
    `event_id` VARCHAR(40) NOT NULL,
    `event_type` VARCHAR(40) NOT NULL,
    `payload` TEXT NOT NULL,
    `attempts` INTEGER NOT NULL DEFAULT 1,
    `status` VARCHAR(20) NOT NULL DEFAULT 'pending',
    `next_attempt_at` DATETIME(0) NOT NULL,
    `last_error` VARCHAR(255) NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `idx_webhook_deliveries_due`(`status`, `next_attempt_at`),
    INDEX `idx_webhook_deliveries_webhook`(`webhook_id`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

