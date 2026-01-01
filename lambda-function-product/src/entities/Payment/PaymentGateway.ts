import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    Unique,
    Index,
  } from 'typeorm';
  
  @Entity({ name: 'payment_gateways' })
  @Unique('uq_gateway_code', ['code'])
  export class PaymentGateway {
    @PrimaryGeneratedColumn()
    id!: number;
  
    /** Short code you’ll reference in code: 'stripe', 'phonepe', etc. */
    @Index()
    @Column({ type: 'varchar', length: 50 })
    code!: string;
  
    /** Human-friendly name */
    @Column({ type: 'varchar', length: 100 })
    name!: string;
  
    /** Optional JSON config (merchant ids, endpoints, flags, etc.) */
    @Column({ name: 'config_json', type: 'jsonb', nullable: true })
    configJson?: Record<string, any> | null;
  
    @Column({ name: 'is_active', type: 'boolean', default: true })
    isActive!: boolean;
  
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
  
    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
  }
  