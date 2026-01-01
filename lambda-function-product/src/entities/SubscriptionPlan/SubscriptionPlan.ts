import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Family } from '../Family/Family';
import { Region } from '../Region'; 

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

  @Column({ name: 'plan_tag', type: 'text', nullable: true })
  planTag?: string | null;

  @Column({ name: 'apple_product_id', type: 'varchar', length: 191, nullable: true, unique: false })
  appleProductId!: string | null;
  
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

  // 🆕 NEW: Nullable Many-to-One relation to Region
  @ManyToOne(() => Region, (region) => region.subscriptionPlans, { nullable: true })
  @JoinColumn({ name: 'region_id' })
  region?: Region | null;

  // 🆕 NEW: Optional region code for quick reference
  @Column({ name: 'region_code', type: 'varchar', length: 16, nullable: true })
  regionCode?: string | null;

  @Column({ name: 'subscription_family_members', type: 'int', default: 2 })
  subscriptionFamilyMembers!: number;

  @Column({ name: 'discount_percentage', type: 'decimal', precision: 5, scale: 2, nullable: true })
  discountPercentage?: number | null;

  // 🆕 Optional validity window; if percentage is set, you can set either/both.
  @Column({ name: 'discount_starts_at', type: 'timestamp', nullable: true })
  discountStartsAt?: Date | null;

  @Column({ name: 'discount_ends_at', type: 'timestamp', nullable: true })
  discountEndsAt?: Date | null;

}
