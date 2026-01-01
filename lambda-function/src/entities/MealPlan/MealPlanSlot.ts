import {
    Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn,
    CreateDateColumn, UpdateDateColumn, Index
  } from 'typeorm';
  import { MealPlanDay } from './MealPlanDay';
  import { Family } from '../Family/Family';
  import { FamilyMealType } from '../FamilyMealType/FamilyMealType';
  
  @Entity({ name: 'meal_plan_slots' })
  @Index('idx_mps_family_day', ['familyId', 'mealPlanDayId'])
  @Index('idx_mps_day_order', ['mealPlanDayId', 'sortOrder'])
  export class MealPlanSlot {
    @PrimaryGeneratedColumn()
    id!: number;
  
    @ManyToOne(() => Family, { onDelete: 'CASCADE', nullable: false })
    @JoinColumn({ name: 'family_id' })
    family!: Family;
  
    @Column({ name: 'family_id' })
    familyId!: number;
  
    @ManyToOne(() => MealPlanDay, { onDelete: 'CASCADE', nullable: false })
    @JoinColumn({ name: 'meal_plan_day_id' })
    day!: MealPlanDay;
  
    @Column({ name: 'meal_plan_day_id' })
    mealPlanDayId!: number;
  
    /** Human label shown in UI: “Breakfast”, “Lunch”, “Meal 1”, “Snack 2”, … */
    @Column({ name: 'meal_label', type: 'varchar', length: 80 })
    mealLabel!: string;
  
    /** Optional reference to the family’s canonical meal-type (for default time). */
    @ManyToOne(() => FamilyMealType, { onDelete: 'SET NULL', nullable: true })
    @JoinColumn({ name: 'family_meal_type_id' })
    familyMealType?: FamilyMealType | null;
  
    @Column({ name: 'family_meal_type_id', type: 'int', nullable: true })
    familyMealTypeId?: number | null;
  
    /** Optional planned time (HH:mm:ss) – copied from FamilyMealType if present. */
    @Column({ name: 'planned_time', type: 'time', nullable: true })
    plannedTime?: string | null;
  
    /** Default order of meals within a day */
    @Column({ name: 'sort_order', type: 'int', default: 0 })
    sortOrder!: number;
  
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
  
    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
  
    @Index('idx_mps_deleted_at')
    @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
    deletedAt?: Date | null;
  }
  