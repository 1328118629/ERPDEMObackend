import { BinLocation, TwinAggregate, StoredItem } from '../domains/twin/domain';

class TwinRepository {
  // Generate a 6x6 Grid map
  async getWarehouseMap(): Promise<TwinAggregate[]> {
    const grid: TwinAggregate[] = [];
    const rows = 6;
    const cols = 6;

    for (let x = 0; x < rows; x++) {
      for (let y = 0; y < cols; y++) {
        // Skip some spots to make aisles (Logistics paths)
        if (y === 2) continue; 

        const binId = `BIN-${String.fromCharCode(65+x)}-0${y+1}`;
        const bin = new BinLocation(
            binId, 
            'Zone A', 
            { x, y, z: 0 }, 
            4, // Max stack height
            'PALLET'
        );

        const items: StoredItem[] = [];
        
        // Randomly populate inventory
        if (Math.random() > 0.3) {
            const stackHeight = Math.floor(Math.random() * 3) + 1;
            for (let z = 0; z < stackHeight; z++) {
                const isFabric = Math.random() > 0.5;
                items.push(new StoredItem(
                    isFabric ? 'SKU-FAB-001' : 'SKU-ACC-002',
                    isFabric ? 'Cotton 60S' : 'YKK Zipper',
                    isFabric ? '#3b82f6' : '#f59e0b', // Blue or Amber
                    100,
                    z
                ));
            }
        }

        grid.push(new TwinAggregate(bin, items));
      }
    }
    return grid;
  }
}

export const twinRepo = new TwinRepository();