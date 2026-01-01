import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from '../User/User';

/**
 * NOTE: added 'monthly' to the enum for monthly schedules.
 * All 'restock' names changed to 'notification'
 */
export type NotificationFrequency = 'daily' | 'weekly' | 'custom' | 'monthly';

@Entity({ name: 'user_notification_settings' })
@Index('uq_user_notification_settings_user', ['userId'], { unique: true })
export class UserNotificationSettings {
  @PrimaryGeneratedColumn()
  id!: number;

  @OneToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column({ name: 'user_id' })
  userId!: number;

  // Toggles matching your UI
  // keep autoRestockEnabled as before
  @Column({ name: 'auto_restock_enabled', type: 'boolean', default: false })
  autoRestockEnabled!: boolean;

  // stock alert toggle (replaces old low_stock_alerts_enabled naming)
  @Column({ name: 'stock_alert_enabled', type: 'boolean', default: true })
  stockAlertEnabled!: boolean;

  // expiry alert toggle
  @Column({ name: 'expiry_alert_enabled', type: 'boolean', default: true })
  expiryAlertEnabled!: boolean;

  // meal plan notifications toggle
  @Column({ name: 'mealplan_enabled', type: 'boolean', default: false })
  mealPlanEnabled!: boolean;

  // daily notification toggle (previously daily_restock_enabled)
  @Column({ name: 'daily_notification_enabled', type: 'boolean', default: false })
  dailyNotificationEnabled!: boolean;

  // Optional: separate “notification frequency” switch (previously restock_frequency_enabled)
  @Column({ name: 'notification_frequency_enabled', type: 'boolean', default: false })
  notificationFrequencyEnabled!: boolean;

  // Schedule (renamed)
  @Column({ name: 'notification_frequency', type: 'varchar', length: 16, nullable: true })
  notificationFrequency?: NotificationFrequency | null;

  // Local time of day "HH:MM" (24h)
  @Column({ name: 'notification_time_local', type: 'time', nullable: true })
  notificationTimeLocal?: string | null;

  // 0..6 (Sun..Sat) when frequency = weekly/custom
  @Column({ name: 'notification_days_of_week', type: 'int', array: true, nullable: true })
  notificationDaysOfWeek?: number[] | null;

  // Custom: every X days (for 'custom' frequency)
  @Column({ name: 'notification_interval_days', type: 'int', nullable: true })
  notificationIntervalDays?: number | null;

  // Monthly: day of month 1..31
  @Column({ name: 'notification_day_of_month', type: 'int', nullable: true })
  notificationDayOfMonth?: number | null;

  // Next scheduled UTC timestamp (computed)
  @Column({ name: 'next_notification_at', type: 'timestamptz', nullable: true })
  nextNotificationAt?: Date | null;

  // IANA TZ e.g. "America/Los_Angeles"
  @Column({ name: 'timezone', type: 'varchar', length: 64, nullable: true })
  timezone?: string | null;

  // Channels to deliver alerts
  @Column({
    name: 'channels_json',
    type: 'jsonb',
    default: () => `'{"push":true,"email":false,"sms":false}'`,
  })
  channelsJson!: { push: boolean; email: boolean; sms: boolean };

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
