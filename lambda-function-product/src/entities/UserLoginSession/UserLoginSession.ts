  import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    ManyToOne,
    JoinColumn
  } from 'typeorm';
  import { User } from '../User/User';
  
  @Entity({ name: 'user_login_sessions' })
  export class UserLoginSession {
    @PrimaryGeneratedColumn()
    id!: number;
  
    @ManyToOne(() => User, (user) => user.loginSessions, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'user_id' })
    user!: User;
  
    @Column({ name: 'login_timestamp', type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
    loginTimestamp!: Date;
  
    @Column({ name: 'logout_timestamp', type: 'timestamp', nullable: true })
    logoutTimestamp?: Date;
  
    @Column({ name: 'ip_address', length: 45, nullable: true })
    ipAddress?: string;
  
    @Column({ name: 'device_info', type: 'text', nullable: true })
    deviceInfo?: string;
  
    @Column({ name: 'firebase_token', type: 'text', nullable: true })
    firebaseToken?: string;
  
    @Column({ name: 'refresh_token', type: 'text', nullable: true })
    refreshToken?: string;
  
    @Column({ name: 'is_active', default: true })
    isActive!: boolean;
  
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;

    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
  }
  