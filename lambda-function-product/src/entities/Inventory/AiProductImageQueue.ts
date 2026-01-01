import {
  Entity, PrimaryGeneratedColumn, Column,
  ManyToOne, JoinColumn, CreateDateColumn, UpdateDateColumn, Index
} from "typeorm";
import { GlobalProductName } from "./GlobalProductName";
import { ProductName } from "./ProductName";

@Entity({ name: "ai_product_image_queue" })
@Index("uq_ai_queue_product", ["productNameId"], { unique: true })   // ← NEW
export class AiProductImageQueue {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => GlobalProductName, { nullable: true, onDelete: "CASCADE" })
  @JoinColumn({ name: "global_product_name_id" })
  globalProductName?: GlobalProductName | null;

  @Column({ name: "global_product_name_id", type: "int", nullable: true })
  globalProductNameId?: number | null;

  @ManyToOne(() => ProductName, { nullable: true, onDelete: "CASCADE" })
  @JoinColumn({ name: "product_name_id" })
  productName?: ProductName | null;

  @Column({ name: "product_name_id", type: "int", nullable: true })
  productNameId?: number | null;

  @Column({ default: "pending" })
  status!: "pending" | "processing" | "done" | "failed";

  @Column({ type: "text", nullable: true })
  error?: string | null;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "processed_at", nullable: true })
  processedAt?: Date | null;
}
