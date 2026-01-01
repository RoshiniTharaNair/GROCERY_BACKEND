// src/entities/User/User.ts
import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    ManyToOne,
    OneToMany,
    JoinColumn,
    RelationId
  } from 'typeorm';
  import { Family } from '../Family/Family';
  import { UserLoginSession } from '../UserLoginSession/UserLoginSession';
  
  @Entity({ name: 'users' })
  export class User {
    @PrimaryGeneratedColumn()
    id!: number;
  
    @Column({ name: 'firebase_uid', unique: true })
    firebaseUid!: string;
  
    // @ManyToOne(() => Family, (family) => family.users, { onDelete: 'SET NULL' })
    // @JoinColumn({ name: 'family_id' })
    // family?: Family;

    @ManyToOne(() => Family, (family) => family.users, {
      onDelete: 'SET NULL',
      nullable: true,
    })
    @JoinColumn({ name: 'family_id' })
    family: Family | null = null; 
    
  
    /** will auto-populate with the FK value */
    @RelationId((user: User) => user.family)
    familyId!: number | null;
  
    @Column({ name: 'primary_user', default: false })
    primaryUser!: boolean;

  
    @Column({ name: 'first_name', nullable: true, length: 100 })
    firstName?: string;
  
    @Column({ name: 'last_name', nullable: true, length: 100 })
    lastName?: string;
  
    @Column({ type: 'date', nullable: true })
    dob?: Date;
  
    @Column({ name: 'phone_number', nullable: true, length: 20 })
    phoneNumber?: string;
  
    @Column({ unique: true, length: 255 })
    email!: string;
  
    @Column({ name: 'password_hash', type: 'text', nullable: true })
    passwordHash?: string;
  
    @Column({ nullable: true, length: 255 })
    name?: string;
  
    @Column({ name: 'cooking_skill_level', type: 'int', nullable: true })
    cookingSkillLevel?: number;
  
    @Column({
      name: 'cooking_skill_description',
      type: 'text',
      nullable: true,
      comment: 'Free-form description of the user’s cooking skill level',
    })
    cookingSkillDescription?: string;

    @Column({ nullable: true, length: 100 })
    region?: string;
  
    @Column({ name: 'unit_metric', nullable: true, length: 20 })
    unitMetric?: string;
  
    @Column({ type: 'text', array: true, nullable: true })
    allergies?: string[];
  
    @Column({ name: 'nutrition_goals', type: 'text', nullable: true })
    nutritionGoals?: string;
  
    @Column({ type: 'text', array: true, nullable: true })
    diets?: string[];
  
    @Column({ name: 'is_active', default: true })
    isActive!: boolean;
  
    @Column({ default: 'member' })
    role!: string;
  
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;

    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
  
    @OneToMany(() => UserLoginSession, (session) => session.user)
    loginSessions!: UserLoginSession[];

    @Column({ name: 'deletion_reason', type: 'text', nullable: true })
    deletionReason?: string | null;
  
  }
  
