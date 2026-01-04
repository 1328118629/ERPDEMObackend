package com.nexus.erpbackend.presentation.inventory;

public class InventorySkuUpsertRequest {
    private String skuId;
    private String name;
    private String category;
    private String subCategory;
    private String uom;
    private Double minStockLevel;
    private Double standardCost;
    private Double movingAverageCost;

    public String getSkuId() {
        return skuId;
    }

    public void setSkuId(String skuId) {
        this.skuId = skuId;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getCategory() {
        return category;
    }

    public void setCategory(String category) {
        this.category = category;
    }

    public String getSubCategory() {
        return subCategory;
    }

    public void setSubCategory(String subCategory) {
        this.subCategory = subCategory;
    }

    public String getUom() {
        return uom;
    }

    public void setUom(String uom) {
        this.uom = uom;
    }

    public Double getMinStockLevel() {
        return minStockLevel;
    }

    public void setMinStockLevel(Double minStockLevel) {
        this.minStockLevel = minStockLevel;
    }

    public Double getStandardCost() {
        return standardCost;
    }

    public void setStandardCost(Double standardCost) {
        this.standardCost = standardCost;
    }

    public Double getMovingAverageCost() {
        return movingAverageCost;
    }

    public void setMovingAverageCost(Double movingAverageCost) {
        this.movingAverageCost = movingAverageCost;
    }
}

