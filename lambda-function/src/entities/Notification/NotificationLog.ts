// src/entities/Notification/NotificationLog.ts
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index } from 'typeorm';

@Entity({ name: 'notification_logs' })
export class NotificationLog {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'user_id', type: 'int' })
  @Index()
  userId!: number;

  @Column({ name: 'type', type: 'varchar', length: 64 })
  type!: string; // e.g. 'restock_reminder'

  @Column({ name: 'meta', type: 'jsonb', nullable: true })
  meta?: any | null;

  @Column({ name: 'message', type: 'text', nullable: true })
  message?: string | null;
  
  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
