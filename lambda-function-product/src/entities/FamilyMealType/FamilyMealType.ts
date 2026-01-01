import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    ManyToOne,
    JoinColumn,
    Unique
  } from 'typeorm';
  import { Family } from '../Family/Family';
  
  @Entity({ name: 'family_meal_types' })
  @Unique(['family', 'mealType'])
  export class FamilyMealType {
    @PrimaryGeneratedColumn()
    id!: number;
  
    @ManyToOne(() => Family, (family) => family.mealTypes, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'family_id' })
    family!: Family;
  
    @Column({ name: 'meal_type', type: 'varchar', length: 50 })
    mealType!: string;
  
    @Column({ name: 'meal_time', type: 'time' })
    mealTime!: string;
  
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;

    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
  }
  