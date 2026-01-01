import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    ManyToOne,
    OneToMany,
    JoinColumn
    } from 'typeorm';
    import { Module } from '../Module/Module';
    import { RolePermission } from '../RolePermission/RolePermission';
    
    export enum PermissionAction {
        READ = 'read',
        WRITE = 'write',
        UPDATE = 'update',
        DELETE = 'delete',
      }
      
    
    @Entity({ name: 'permissions' })
    export class Permission {
    @PrimaryGeneratedColumn()
    id!: number;
    
    @ManyToOne(() => Module, (m) => m.permissions, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'module_id' })
    module!: Module;
    
    @Column({ name: 'module_id', type: 'int' })
    moduleId!: number;
    
    @Column({ type: 'enum', enum: PermissionAction })
    action!: PermissionAction;
    
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
    
    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
    
    @OneToMany(() => RolePermission, (rp) => rp.permission)
    roles!: RolePermission[];
    }
    
    