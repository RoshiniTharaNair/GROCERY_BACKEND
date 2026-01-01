import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  OneToMany,
} from 'typeorm';
import { SubscriptionPlan } from '../SubscriptionPlan/SubscriptionPlan';

@Entity({ name: 'regions' })
export class Region {
  @PrimaryGeneratedColumn()
  id!: number;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 100 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description?: string;

  @Index({ unique: true })
  @Column({ name: 'code', type: 'varchar', length: 16 })
  code!: string;

  // Optional image URL for the region
  @Column({ name: 'image_url', type: 'text', nullable: true })
  imageUrl?: string;

  // 🆕 NEW: Make currency nullable to avoid data loss
  @Column({ type: 'varchar', length: 8, nullable: true })
  currency?: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;

  // One-to-Many relationship with SubscriptionPlan
  @OneToMany(() => SubscriptionPlan, (plan) => plan.region)
  subscriptionPlans?: SubscriptionPlan[];
}
