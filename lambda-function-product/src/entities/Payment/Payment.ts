import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    ManyToOne,
    JoinColumn,
    CreateDateColumn,
    UpdateDateColumn,
    Index,
  } from 'typeorm';
  import { Family } from '../Family/Family';
  import { User } from '../User/User';
  import { SubscriptionPlan } from '../SubscriptionPlan/SubscriptionPlan';
  import { NumericTransformer } from '../_utils/NumericTransformer';
  import { PaymentGateway } from './PaymentGateway';
  
  export enum PaymentStatus {
    PENDING = 'pending',
    REQUIRES_ACTION = 'requires_action',
    SUCCEEDED = 'succeeded',
    FAILED = 'failed',
    CANCELED = 'canceled',
  }
  
  @Entity({ name: 'payments' })
  @Index('idx_payments_provider_refs', [
    'paymentGatewayId',
    'providerPaymentIntentId',
    'providerCheckoutSessionId',
  ])
  export class Payment {
    @PrimaryGeneratedColumn()
    id!: number;
  
// entities/Payment/Payment.ts
@ManyToOne(() => Family, { onDelete: 'CASCADE', nullable: true })
@JoinColumn({ name: 'family_id' })
family?: Family | null;

@Column({ name: 'family_id', type: 'int', nullable: true })
familyId?: number | null;

  
    @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
    @JoinColumn({ name: 'user_id' })
    user?: User | null;
    @Column({ name: 'user_id', nullable: true })
    userId?: number | null;
  
    @ManyToOne(() => SubscriptionPlan, { onDelete: 'SET NULL', nullable: true })
    @JoinColumn({ name: 'subscription_plan_id' })
    subscriptionPlan?: SubscriptionPlan | null;
    @Column({ name: 'subscription_plan_id', nullable: true })
    subscriptionPlanId?: number | null;
  
    /** Gateway (Stripe now; PhonePe later) */
    @ManyToOne(() => PaymentGateway, { onDelete: 'RESTRICT', nullable: false })
    @JoinColumn({ name: 'payment_gateway_id' })
    paymentGateway!: PaymentGateway;
    @Column({ name: 'payment_gateway_id' })
    paymentGatewayId!: number;
  
    /** Provider-side references */
    @Column({ name: 'provider_payment_intent_id', type: 'varchar', length: 120, nullable: true })
    providerPaymentIntentId?: string | null;
  
    @Column({ name: 'provider_checkout_session_id', type: 'varchar', length: 120, nullable: true })
    providerCheckoutSessionId?: string | null;
  
    /** Currency & amounts */
    @Column({ type: 'varchar', length: 10, default: 'usd' })
    currency!: string;
  
    @Column({ name: 'amount', type: 'numeric', precision: 12, scale: 2, transformer: NumericTransformer })
    amount!: number;
  
    /** Amount in minor units (cents/paise) for Stripe/PhonePe */
    @Column({ name: 'amount_minor', type: 'int' })
    amountMinor!: number;
  
    @Column({ type: 'enum', enum: PaymentStatus, default: PaymentStatus.PENDING })
    status!: PaymentStatus;
  
    @Column({ name: 'receipt_url', type: 'text', nullable: true })
    receiptUrl?: string | null;
  
    @Column({ name: 'raw_last_event', type: 'jsonb', nullable: true })
    rawLastEvent?: any | null;
  
    @Column({ name: 'purchase_id', type: 'varchar', length: 50, nullable: true })
    purchaseId?: string | null;
  
    @Column({ name: 'product_id', type: 'varchar', length: 50, nullable: true })
    productId?: string | null;
  
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
  
    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
  
    @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
    deletedAt?: Date | null;
  }
  