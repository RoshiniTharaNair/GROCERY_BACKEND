import {
    Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn,
    CreateDateColumn, UpdateDateColumn, Index, Unique
  } from 'typeorm';
  import { Family } from '../Family/Family';
  
  @Entity({ name: 'meal_plan_days' })
  @Unique('uq_mpd_family_date', ['familyId', 'planDate'])
  @Index('idx_mpd_family_date', ['familyId', 'planDate'])
  export class MealPlanDay {
    @PrimaryGeneratedColumn()
    id!: number;
  
    @ManyToOne(() => Family, { onDelete: 'CASCADE', nullable: false })
    @JoinColumn({ name: 'family_id' })
    family!: Family;
  
    @Column({ name: 'family_id' })
    familyId!: number;
  
    /** YYYY-MM-DD (naive date; treat as local family day) */
    @Column({ name: 'plan_date', type: 'date' })
    planDate!: string;
  
    @Column({ name: 'notes', type: 'text', nullable: true })
    notes?: string | null;
  
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
  
    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
  
    @Index('idx_mpd_deleted_at')
    @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
    deletedAt?: Date | null;
  }
  