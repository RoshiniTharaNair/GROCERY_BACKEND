// src/entities/Inventory/GlobalProductName.ts
import {
  Entity, PrimaryGeneratedColumn, Column,
  CreateDateColumn, UpdateDateColumn, Index
} from 'typeorm';

@Entity({ name: 'global_product_names' })
@Index('uq_global_pn_canonical', ['canonicalName'], { unique: true })
@Index('uq_global_pn_collapsed', ['collapsedName'], { unique: true })
export class GlobalProductName {
  @PrimaryGeneratedColumn()
  id!: number;

  /** normalized, lowercase, single space: e.g. "milk" */
  @Column({ name: 'canonical_name', type: 'varchar', length: 255 })
  canonicalName!: string;

  /** canonicalName without spaces, for fast lookup: "milk" / "wholemilk" */
  @Column({ name: 'collapsed_name', type: 'varchar', length: 255 })
  collapsedName!: string;

  /** nice label to show in UI */
  @Column({ name: 'default_display_name', type: 'varchar', length: 255 })
  defaultDisplayName!: string;

  /** shared image URL across all families */
  @Column({ name: 'image_url', type: 'text', nullable: true })
  imageUrl?: string | null;

  /** optional synonyms: "milk", "millk", "milk fresh", etc. */
  @Column({ name: 'synonyms', type: 'text', array: true, nullable: true })
  synonyms?: string[] | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
