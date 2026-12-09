export const MAX_REVEAL_IMAGES = 3;
export const REVEAL_IMAGE_LIMITS = { url: 1024, alt: 160, caption: 280 };

export function normalizeRevealImages(value = []) {
    if (!Array.isArray(value) || value.length > MAX_REVEAL_IMAGES) throw new Error('invalid-reveal-images');
    return Array.from(value, image => {
        const invalid = () => new Error('invalid-reveal-images');
        if (!image || typeof image !== 'object' || Array.isArray(image) ||
            Object.keys(image).some(key => !['url', 'alt', 'caption'].includes(key)) ||
            typeof image.url !== 'string' || typeof image.alt !== 'string' ||
            (image.caption !== undefined && typeof image.caption !== 'string')) throw invalid();
        const url = image.url.trim();
        const alt = image.alt.trim();
        const caption = (image.caption || '').trim();
        if (!/^https:\/\//.test(url) || /[\s\\]/.test(url) || !alt ||
            url.length > REVEAL_IMAGE_LIMITS.url || alt.length > REVEAL_IMAGE_LIMITS.alt ||
            caption.length > REVEAL_IMAGE_LIMITS.caption) throw invalid();
        const parsedUrl = new URL(url);
        if (!parsedUrl.hostname || parsedUrl.username || parsedUrl.password) throw invalid();
        return { url, alt, ...(caption ? { caption } : {}) };
    });
}

export function canonicalRevealImages(value) {
    try {
        const normalized = normalizeRevealImages(value);
        return normalized.length > 0 && normalized.every((image, index) => {
            const input = value[index];
            return Object.keys(input).length === Object.keys(image).length &&
                Object.keys(image).every(key => input[key] === image[key]);
        });
    } catch {
        return false;
    }
}
