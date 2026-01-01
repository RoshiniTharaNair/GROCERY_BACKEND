import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    OneToMany
    } from 'typeorm';
    import { EmployeeRole } from '../EmployeeRole/EmployeeRole';
    
    @Entity({ name: 'employees' })
    export class Employee {
    @PrimaryGeneratedColumn()
    id!: number;
    
    @Column({ name: 'first_name', length: 100 })
    firstName!: string;
    
    @Column({ name: 'last_name', length: 100 })
    lastName!: string;
    
    @Column({ unique: true, length: 255 })
    email!: string;
        
    @Column({ name: 'is_active', default: true })
    isActive!: boolean;
    
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
    
    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
    
    @OneToMany(() => EmployeeRole, (er) => er.employee)
    roles!: EmployeeRole[];
  // previously:
  // @Column({ name: 'firebase_uid', nullable: true, unique: true })
  // firebaseUid?: string | null;

  // explicit DB type to avoid inference problems
  @Column({ name: 'firebase_uid', type: 'varchar', length: 255, nullable: true, unique: true })
  firebaseUid?: string | null;


    }