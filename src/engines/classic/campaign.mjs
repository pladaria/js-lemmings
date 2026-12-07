/** Level numbering and difficulty groups belong to a campaign, not to the engine. */
export class ClassicCampaign {
    constructor(ratings) {
        let first = 0;
        this.ratings = ratings.map(({ name, levels }) => {
            if (!name || !Number.isInteger(levels) || levels <= 0)
                throw new Error("Invalid campaign rating");
            const rating = { name, levels, first };
            first += levels;
            return rating;
        });
        if (!first) throw new Error("A campaign must contain levels");
        this.levelCount = first;
    }
    ratingIndex(level) {
        this.checkLevel(level);
        return this.ratings.findIndex((rating) => level < rating.first + rating.levels);
    }
    levelInfo(level) {
        const rating = this.ratings[this.ratingIndex(level)];
        return { rating: rating.name, number: level - rating.first + 1 };
    }
    checkLevel(level) {
        if (!Number.isInteger(level) || level < 0 || level >= this.levelCount)
            throw new RangeError(`Level must be between 0 and ${this.levelCount - 1}`);
    }
}
