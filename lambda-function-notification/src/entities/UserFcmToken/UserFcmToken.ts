// src/entities/UserFcmToken.ts
import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    ManyToOne,
    JoinColumn,
    CreateDateColumn,
    UpdateDateColumn,
    Index
  } from 'typeorm';
  import { User } from '../User/User';
  
  @Entity({ name: 'user_fcm_tokens' })
  @Index('idx_uft_user_device', ['userId', 'deviceId'])
  @Index('idx_uft_token', ['token'])
  export class UserFcmToken {
    @PrimaryGeneratedColumn()
    id!: number;
  
    @ManyToOne(() => User, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'user_id' })
    user!: User;
  
    @Column({ name: 'user_id' })
    userId!: number;
  
    // the actual FCM registration token
    @Column({ name: 'token', type: 'text' })
    token!: string;
  
    // optional device identifier (uuid from client)
    @Column({ name: 'device_id', type: 'varchar', length: 200, nullable: true })
    deviceId?: string | null;
  
    // optional device info (phone model, os version)
    @Column({ name: 'device_info', type: 'text', nullable: true })
    deviceInfo?: string | null;
  
    // platform like 'android' | 'ios' | 'web'
    @Column({ name: 'platform', type: 'varchar', length: 50, nullable: true })
    platform?: string | null;
  
    // mark active vs logically removed
    @Column({ name: 'is_active', default: true })
    isActive!: boolean;
  
    // soft-delete timestamp
    @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
    deletedAt?: Date | null;
  
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
  
    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
  }
  