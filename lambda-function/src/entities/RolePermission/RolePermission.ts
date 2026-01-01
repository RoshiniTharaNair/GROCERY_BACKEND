import {
    Entity,
    PrimaryGeneratedColumn,
    CreateDateColumn,
    UpdateDateColumn,
    ManyToOne,
    JoinColumn,
    Column
    } from 'typeorm';
    import { Role } from '../Role/Role';
    import { Permission } from '../Permission/Permission';
    
    @Entity({ name: 'role_permissions' })
    export class RolePermission {
    @PrimaryGeneratedColumn()
    id!: number;
    
    @ManyToOne(() => Role, (r) => r.permissions, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'role_id' })
    role!: Role;
    
    @Column({ name: 'role_id', type: 'int' })
    roleId!: number;
    
    @ManyToOne(() => Permission, (p) => p.roles, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'permission_id' })
    permission!: Permission;
    
    @Column({ name: 'permission_id', type: 'int' })
    permissionId!: number;
    
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
    
    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
    }