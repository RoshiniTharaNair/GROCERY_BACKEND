import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    OneToMany,
    Index
  } from 'typeorm';
  import { Family } from '../Family/Family';
  
  export enum ValidityUnit {
    DAYS = 'days',
    MONTHS = 'months',
    YEARS = 'years',
  }
  
  @Entity({ name: 'subscription_plans' })
  export class SubscriptionPlan {
    @PrimaryGeneratedColumn()
    id!: number;
  
    @Column({ unique: true, length: 100 })
    name!: string;
  
    @Column({ type: 'enum', enum: ValidityUnit })
    validityUnit!: ValidityUnit;
  
    @Column({ type: 'int', name: 'validity_value' })
    validityValue!: number;

    @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
    price!: number;
  
    @Column({ type: 'text', nullable: true })
    description?: string;
  
// In SubscriptionPlan entity:
@Column({ name: 'subscription_features', type: 'simple-array', nullable: true })
subscriptionFeatures?: string[] | null;  
    
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
  
    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;

    @Index('idx_subscription_deleted_at')
    @Column({ name: 'deleted_at', type: 'timestamp', nullable: true })
    deletedAt?: Date | null;
  
    @OneToMany(() => Family, (family) => family.subscriptionPlan)
    families!: Family[];
  }