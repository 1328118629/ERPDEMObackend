
import { 
  IDesignRepository, 
  DesignAggregate, 
  StyleMaster, 
  TechPack, 
  StandardOperation,
  IELevel,
  StyleModule
} from '../domains/design/domain';

class DesignRepository implements IDesignRepository {
  private styles = new Map<string, DesignAggregate>();
  
  // --- 🧵 IE 标准原子库 (基于论文“语境+动作”理念设定) ---
  private ieLibrary: StandardOperation[] = [
      // 缝纫类 (Sewing Atoms)
      new StandardOperation('ATOM-SEW-001', '直线平缝 20cm', 'ATOM', '缝纫', 0.12, '电脑平缝机', 2),
      new StandardOperation('ATOM-SEW-002', '曲线转角对位', 'ATOM', '缝纫', 0.25, '电脑平缝机', 5),
      new StandardOperation('ATOM-SEW-003', '五线包缝起针', 'ATOM', '缝纫', 0.08, '五线包缝机', 3),
      new StandardOperation('ATOM-SEW-004', '双针贴条作业', 'ATOM', '缝纫', 0.45, '双针链式机', 6),
      new StandardOperation('ATOM-SEW-005', '自动圆头锁眼', 'ATOM', '缝纫', 0.35, '自动锁眼机', 4),
      
      // 裁剪与准备 (Cutting & Prep)
      new StandardOperation('ATOM-CUT-001', '全自动铺布', 'ATOM', '准备', 0.05, '自动铺布机', 2),
      new StandardOperation('ATOM-CUT-002', '样板激光切割', 'ATOM', '裁剪', 0.85, '激光裁床', 7),
      new StandardOperation('ATOM-CUT-003', '裁片编号盖章', 'ATOM', '准备', 0.02, '手动', 1),
      new StandardOperation('ATOM-CUT-004', '粘合衬热压', 'ATOM', '准备', 0.15, '连续压衬机', 3),
      
      // 装饰与后道 (Finishing & Acc)
      new StandardOperation('ATOM-ACC-001', '激光对位钉扣', 'ATOM', '装饰', 0.10, '自动钉扣机', 3),
      new StandardOperation('ATOM-ACC-002', '手工装饰结', 'ATOM', '装饰', 2.50, '手工', 9),
      new StandardOperation('ATOM-FIN-001', '大身人形整烫', 'ATOM', '后道', 0.95, '人形烫台', 4),
      new StandardOperation('ATOM-FIN-002', '剪除余线(手工)', 'ATOM', '后道', 0.40, '吸线头机', 2),
      
      // 工艺段 (Procedures - 由原子组成的决策单元)
      new StandardOperation('PROC-COLLAR-01', '领口翻折定型', 'PROCEDURE', '缝纫', 1.25, '专机', 5),
      new StandardOperation('PROC-POCKET-02', '侧插袋贴袋缝', 'PROCEDURE', '缝纫', 3.40, '模板机', 6),
  ];

  private modules: StyleModule[] = [
      new StyleModule('MOD-TEE-01', '标准领口模块', [{ opId: 'PROC-COLLAR-01', opName: '领口定型', targetSmv: 1.25 }])
  ];

  constructor() { this.seed(); }

  private seed() {
    const now = new Date();
    const id1 = 'ST-2024-DENIM-01';
    const d1 = new StyleMaster(id1, '原色重磅单宁夹克', 'FW24', 'Sarah Wu', 'IDEATION', 8, now, 'O-LINE', 'DENIM');
    const tech1 = new TechPack(id1, [], [], [], {});
    this.styles.set(id1, new DesignAggregate(d1, tech1));

    const id2 = 'ST-HIST-TEE-001';
    const d2 = new StyleMaster(id2, '基础款 240g 短袖 T', 'SS24', 'System', 'DONE', 2, new Date('2023-11-01'), 'H-LINE', 'COTTON');
    const tech2 = new TechPack(id2, [
        { opId: 'ATOM-SEW-001', opName: '侧缝直线平缝', targetSmv: 0.12, order: 1 }
    ], ['Cotton Fabric'], [], { assembled: true });
    this.styles.set(id2, new DesignAggregate(d2, tech2));
  }

  async findAll(): Promise<DesignAggregate[]> { return Array.from(this.styles.values()); }
  async findById(id: string): Promise<DesignAggregate | null> { return this.styles.get(id) || null; }
  async save(agg: DesignAggregate): Promise<void> { this.styles.set(agg.id, agg); }
  
  async getIEAssets(level: IELevel): Promise<StandardOperation[]> {
      return this.ieLibrary.filter(op => op.level === level);
  }

  async getModules(): Promise<StyleModule[]> {
      return [...this.modules];
  }

  async delete(id: string): Promise<void> { this.styles.delete(id); }

  async clone(id: string): Promise<string> {
      const original = this.styles.get(id);
      if (!original) throw new Error("Style not found");
      const newId = `${original.id}-REV`;
      const newMaster = new StyleMaster(newId, `${original.master.name} (修订版)`, original.master.season, original.master.leadDesigner, 'IDEATION', original.master.complexityScore, new Date(), original.master.silhouette, original.master.fabricCategory);
      this.styles.set(newId, new DesignAggregate(newMaster, new TechPack(newId, [...original.techPack.operations], [...original.techPack.materials], [...original.techPack.linkedOps], {})));
      return newId;
  }
}

export const designRepo = new DesignRepository();
