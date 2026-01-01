import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    OneToMany
    } from 'typeorm';
    import { RolePermission } from '../RolePermission/RolePermission';
    import { EmployeeRole } from '../EmployeeRole/EmployeeRole';
    
    @Entity({ name: 'roles' })
    export class Role {
    @PrimaryGeneratedColumn()
    id!: number;
    
    @Column({ unique: true, length: 50 })
    name!: string;
    
    @Column({ type: 'text', nullable: true })
    description?: string;
    
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
    
    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
    
    @OneToMany(() => RolePermission, (rp) => rp.role)
    permissions!: RolePermission[];
    
    @OneToMany(() => EmployeeRole, (er) => er.role)
    employees!: EmployeeRole[];
    }