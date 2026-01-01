// src/entities/Store/OnlineStore.ts
import {
  Entity, PrimaryGeneratedColumn, Column,
  CreateDateColumn, UpdateDateColumn, Index, Unique
} from 'typeorm';

@Entity({ name: 'online_stores' })
// @Unique('uq_store_name', ['name'])
@Index('uq_store_name_active', ['name'], { unique: true, where: '"deleted_at" IS NULL' })
export class OnlineStore {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'varchar', length: 120 })
  name!: string; // e.g., "Instacart"

  @Column({ type: 'varchar', length: 140, nullable: true })
  slug?: string | null; // e.g., "instacart"

  @Column({ name: 'website_url', type: 'text', nullable: true })
  websiteUrl?: string | null;

@Column({ name: 'logo_url', type: 'text', nullable: true })
logoUrl?: string | null;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;

  @Index('idx_store_deleted_at')
  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt?: Date | null;
}
