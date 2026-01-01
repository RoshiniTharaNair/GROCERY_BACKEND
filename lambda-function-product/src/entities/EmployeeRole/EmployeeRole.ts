import {
    Entity,
    PrimaryGeneratedColumn,
    CreateDateColumn,
    UpdateDateColumn,
    ManyToOne,
    JoinColumn,
    Column
    } from 'typeorm';
    import { Employee } from '../Employee/Employee';
    import { Role } from '../Role/Role';
    
    @Entity({ name: 'employee_roles' })
    export class EmployeeRole {
    @PrimaryGeneratedColumn()
    id!: number;
    
    @ManyToOne(() => Employee, (e) => e.roles, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'employee_id' })
    employee!: Employee;
    
    @Column({ name: 'employee_id', type: 'bigint' })
    employeeId!: number;
    
    @ManyToOne(() => Role, (r) => r.employees, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'role_id' })
    role!: Role;
    
    @Column({ name: 'role_id', type: 'int' })
    roleId!: number;
    
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
    
    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
    }