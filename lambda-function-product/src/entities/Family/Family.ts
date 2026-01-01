import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    OneToMany,
    ManyToOne,
    JoinColumn,
    BeforeInsert,
    BeforeUpdate
  } from 'typeorm';
  import { User } from '../User/User';
  import { FamilyMealType } from '../FamilyMealType/FamilyMealType';
  import { SubscriptionPlan, ValidityUnit } from '../SubscriptionPlan/SubscriptionPlan';

  @Entity({ name: 'families' })
  export class Family {
    @PrimaryGeneratedColumn()
    id!: number;
  
    @Column({ name: 'family_code', unique: true, length: 50 })
    familyCode!: string;

    @Column({ name: 'family_name', type: 'varchar', length: 100, nullable: true })
    familyName?: string;
  
    @ManyToOne(() => SubscriptionPlan, (plan) => plan.families, { nullable: true })
    @JoinColumn({ name: 'subscription_plan_id' })
    subscriptionPlan?: SubscriptionPlan;
  
    @Column({ name: 'subscription_plan_id', type: 'int', nullable: true })
    subscriptionPlanId?: number;

    @Column({ name: 'subscription_active', default: false })
    subscriptionActive!: boolean;
  
    @Column({ name: 'subscription_started_at', type: 'timestamp', nullable: true })
    subscriptionStartedAt?: Date;
  
    @Column({ name: 'subscription_cancelled_at', type: 'timestamp', nullable: true })
    subscriptionCancelledAt?: Date;
  
    @Column({ name: 'subscription_cancellation_reason', type: 'text', nullable: true })
    subscriptionCancellationReason?: string | null;
    
    @Column({ name: 'preferred_cuisine_id', type: 'int', array: true, nullable: true })
    preferredCuisineIds?: number[];
  
    @Column({ type: 'varchar', length: 50, nullable: true })
    region?: string;
  
    @Column({ type: 'varchar', length: 20, nullable: true })
    zipcode?: string;
  
    @Column({ type: 'jsonb', nullable: true })
    location?: { lat: number; lng: number };
      
    @Column({ name: 'servings_count', type: 'int', nullable: true })
    servingsCount?: number | null;
    
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
  
    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
  
    @OneToMany(() => User, (user) => user.family)
    users!: User[];
  
    @OneToMany(() => FamilyMealType, (mealType) => mealType.family)
    mealTypes!: FamilyMealType[];

    @Column({ name: 'subscription_validity_ends_at', type: 'timestamp', nullable: true })
    subscriptionValidityEndsAt?: Date | null;
  
    @BeforeInsert()
    @BeforeUpdate()
    computeValidityEndsAt() {
      // Need a start date and a plan (relation OR id + preloaded relation)
      if (!this.subscriptionStartedAt || (!this.subscriptionPlan && !this.subscriptionPlanId)) {
        // this.subscriptionValidityEndsAt = null;
        return;
      }
  
      const plan = this.subscriptionPlan as SubscriptionPlan | undefined;
      if (!plan || typeof plan.validityValue !== 'number' || plan.validityValue <= 0 || !plan.validityUnit) {
        // this.subscriptionValidityEndsAt = null;
        return;
      }
  
      const start = new Date(this.subscriptionStartedAt);
      const end = new Date(start);
  
      switch (plan.validityUnit) {
        case ValidityUnit.DAYS:
          end.setUTCDate(end.getUTCDate() + plan.validityValue);
          break;
        case ValidityUnit.MONTHS:
          end.setUTCMonth(end.getUTCMonth() + plan.validityValue);
          break;
        case ValidityUnit.YEARS:
          end.setUTCFullYear(end.getUTCFullYear() + plan.validityValue);
          break;
        default:
          this.subscriptionValidityEndsAt = null;
          return;
      }
  
    }
  }
  