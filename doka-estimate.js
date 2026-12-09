
(function () {
    "use strict";

    const STORAGE_KEY = "dokaTeamMaterialsEstimate_v2";
    const EVENT_NAME = "doka:estimate-updated";

    // Временное хранилище текущего сеанса.
    // sessionStorage очищается браузером после завершения сеанса вкладки.
    function readStorage() {
        try {
            const data = JSON.parse(sessionStorage.getItem(STORAGE_KEY));

            return data && typeof data === "object" && data.sections
                ? data
                : { sections: {} };
        } catch (error) {
            return { sections: {} };
        }
    }

    function writeStorage(data) {
        try {
            sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data));
            window.dispatchEvent(new CustomEvent(EVENT_NAME));
            return true;
        } catch (error) {
            console.error("DOKA-TEAM: не удалось сохранить расчёт.", error);
            return false;
        }
    }

    // Очистка данных
    function cleanText(value) {
        return String(value == null ? "" : value).trim();
    }

    function cleanNumber(value) {
        const number = Number(
            String(value == null ? "" : value).replace(",", ".")
        );

        return Number.isFinite(number) && number > 0 ? number : 0;
    }

    function cleanUrl(value) {
        const url = cleanText(value);

        if (!url) return "";

        try {
            const parsed = new URL(url, window.location.origin);

            if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
                return "";
            }

            return parsed.href;
        } catch (error) {
            return "";
        }
    }

    function escapeHTML(value) {
        return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
            return {
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#039;"
            }[char];
        });
    }

    function formatQuantity(value) {
        return new Intl.NumberFormat("ru-RU", {
            maximumFractionDigits: 2
        }).format(value);
    }

    // Получение всех сохранённых разделов текущего сеанса
    function getSections() {
        return readStorage().sections;
    }

    // Сохранение раздела из дочернего калькулятора
    function saveSection(section) {
        if (!section || !cleanText(section.id)) {
            console.error("DOKA-TEAM: не указан ID раздела.");
            return false;
        }

        const id = cleanText(section.id);

        const items = Array.isArray(section.items)
            ? section.items.map(function (item) {
                return {
                    name: cleanText(item.name),
                    quantity: cleanNumber(item.quantity),
                    unit: cleanText(item.unit),
                    category: cleanText(item.category || "Материалы"),

                    // Упаковка и характеристики — отдельно от названия
                    pack: cleanText(item.pack),
                    specification: cleanText(item.specification),

                    // Данные карточки товара
                    image: cleanUrl(item.image),
                    url: cleanUrl(item.url || item.link),
                    store: cleanText(item.store)
                };
            }).filter(function (item) {
                return item.name && item.quantity > 0 && item.unit;
            })
            : [];

        const data = readStorage();

        data.sections[id] = {
            id: id,
            title: cleanText(section.title || id),
            subtitle: cleanText(section.subtitle),
            updatedAt: new Date().toISOString(),
            items: items
        };

        return writeStorage(data);
    }

    // Удаление одного раздела
    function removeSection(id) {
        const sectionId = cleanText(id);

        if (!sectionId) return false;

        const data = readStorage();

        if (!data.sections[sectionId]) return false;

        delete data.sections[sectionId];

        return writeStorage(data);
    }

    // Очистка всех расчётов текущего сеанса
    function clearAll() {
        return writeStorage({ sections: {} });
    }

    // Совместимость со старым интерфейсом.
    // Общий список материалов больше не отображается.
    function getAggregated() {
        return [];
    }

    // Карточка отдельного материала
    function renderItem(item) {
        const imageHTML = item.image
            ? `
                <div class="doka-material-image">
                    <img
                        src="${escapeHTML(item.image)}"
                        alt="${escapeHTML(item.name)}"
                        loading="lazy"
                        onerror="this.parentElement.classList.add('doka-image-error');this.remove();">
                </div>
            `
            : `
                <div class="doka-material-image doka-material-image-empty">
                    <span>Материал</span>
                </div>
            `;

        const details = [];

        if (item.pack) {
            details.push(escapeHTML(item.pack));
        }

        if (item.specification) {
            details.push(escapeHTML(item.specification));
        }

        const detailsHTML = details.length
            ? `<div class="doka-material-details">${details.join(" · ")}</div>`
            : "";

        const storeHTML = item.url
            ? `
                <a
                    class="doka-material-link"
                    href="${escapeHTML(item.url)}"
                    target="_blank"
                    rel="noopener noreferrer">
                    ${item.store
                        ? "Открыть в " + escapeHTML(item.store)
                        : "Посмотреть товар"}
                </a>
            `
            : "";

        return `
            <article class="doka-material-item">
                ${imageHTML}

                <div class="doka-material-info">
                    <strong class="doka-material-name">
                        ${escapeHTML(item.name)}
                    </strong>

                    <div class="doka-material-quantity">
                        ${formatQuantity(item.quantity)}
                        ${escapeHTML(item.unit)}
                    </div>

                    ${detailsHTML}
                    ${storeHTML}
                </div>
            </article>
        `;
    }

    // Формирование сохранённых разделов
    function renderSummary() {
        const container = document.getElementById("doka-estimate-summary");

        if (!container) return;

        // Сохраняем раскрытые разделы при обновлении
        const openSections = new Set(
            Array.from(
                container.querySelectorAll("details.doka-estimate-section[open]")
            ).map(function (element) {
                return element.dataset.sectionId;
            })
        );

        const sections = Object.values(getSections());

        if (!sections.length) {
            container.innerHTML = "";
            return;
        }

        const sectionsHTML = sections.map(function (section) {
            const items = section.items || [];
            const isOpen = openSections.has(section.id);

            const itemsHTML = items.length
                ? items.map(renderItem).join("")
                : `
                    <p class="doka-estimate-empty">
                        В этом разделе пока нет сохранённых материалов.
                    </p>
                `;

            return `
                <details
                    class="doka-estimate-section"
                    data-section-id="${escapeHTML(section.id)}"
                    ${isOpen ? "open" : ""}>

                    <summary class="doka-estimate-section-summary">
                        <span class="doka-estimate-section-title">
                            <strong>${escapeHTML(section.title)}</strong>
                            ${section.subtitle
                                ? `<small>${escapeHTML(section.subtitle)}</small>`
                                : ""}
                        </span>

                        <span class="doka-estimate-section-meta">
                            <span class="doka-estimate-position-count">
                                ${items.length} поз.
                            </span>
                            <span class="doka-estimate-section-toggle"></span>
                        </span>
                    </summary>

                    <div class="doka-estimate-section-content">
                        <div class="doka-material-list">
                            ${itemsHTML}
                        </div>

                        <div class="doka-estimate-section-footer">
                            <button
                                type="button"
                                class="doka-estimate-remove"
                                data-remove-section="${escapeHTML(section.id)}">
                                Удалить расчёт
                            </button>
                        </div>
                    </div>
                </details>
            `;
        }).join("");

        container.innerHTML = `
            <div class="doka-estimate">
                <div class="doka-estimate-sections">
                    ${sectionsHTML}
                </div>
            </div>
        `;
    }

    // Стеклянное оформление DOKA-TEAM
    function addStyles() {
        if (document.getElementById("doka-estimate-styles")) return;

        const style = document.createElement("style");
        style.id = "doka-estimate-styles";

        style.textContent = `
            .doka-estimate {
                width: 100%;
                max-width: 1000px;
                margin: 24px auto 0;
                color: #fff;
                font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            }

            .doka-estimate-sections {
                display: grid;
                gap: 10px;
            }

            .doka-estimate-section {
                display: block;
                overflow: hidden;
                margin: 0;
                background: rgba(0, 0, 0, .66);
                border: 1px solid rgba(212, 175, 55, .35);
                border-radius: 10px;
                box-shadow: 0 8px 25px rgba(0, 0, 0, .25);
                backdrop-filter: blur(12px);
                -webkit-backdrop-filter: blur(12px);
            }

            .doka-estimate-section-summary {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 15px;
                min-height: 54px;
                padding: 13px 18px;
                cursor: pointer;
                list-style: none;
                text-align: left;
                transition: background .2s ease;
            }

            .doka-estimate-section-summary::-webkit-details-marker {
                display: none;
            }

            .doka-estimate-section-summary::marker {
                content: "";
            }

            .doka-estimate-section-summary:hover {
                background: rgba(212, 175, 55, .09);
            }

            .doka-estimate-section-title {
                display: flex;
                flex-direction: column;
                gap: 3px;
                min-width: 0;
            }

            .doka-estimate-section-title strong {
                color: #d4af37;
                font-size: 15px;
                font-weight: 700;
            }

            .doka-estimate-section-title small {
                color: rgba(255, 255, 255, .65);
                font-size: 12px;
            }

            .doka-estimate-section-meta {
                display: flex;
                align-items: center;
                gap: 15px;
                flex-shrink: 0;
            }

            .doka-estimate-position-count {
                color: rgba(255, 255, 255, .65);
                font-size: 12px;
            }

            .doka-estimate-section-toggle {
                display: block;
                width: 9px;
                height: 9px;
                border-right: 2px solid #d4af37;
                border-bottom: 2px solid #d4af37;
                transform: rotate(45deg);
                transition: transform .2s ease;
                margin-top: -5px;
            }

            .doka-estimate-section[open]
            > .doka-estimate-section-summary
            .doka-estimate-section-toggle {
                transform: rotate(225deg);
                margin-top: 5px;
            }

            .doka-estimate-section-content {
                padding: 14px 16px 16px;
                border-top: 1px solid rgba(212, 175, 55, .2);
            }

            .doka-material-list {
                display: grid;
                gap: 10px;
            }

            .doka-material-item {
                display: grid;
                grid-template-columns: 88px minmax(0, 1fr);
                gap: 15px;
                align-items: center;
                padding: 11px;
                background: rgba(255, 255, 255, .055);
                border: 1px solid rgba(255, 255, 255, .09);
                border-radius: 8px;
            }

            .doka-material-image {
                display: flex;
                align-items: center;
                justify-content: center;
                width: 88px;
                height: 88px;
                overflow: hidden;
                background: rgba(255, 255, 255, .07);
                border-radius: 6px;
            }

            .doka-material-image img {
                display: block;
                width: 100%;
                height: 100%;
                object-fit: contain;
            }

            .doka-material-image-empty {
                color: rgba(255, 255, 255, .4);
                font-size: 11px;
            }

            .doka-material-info {
                min-width: 0;
            }

            .doka-material-name {
                display: block;
                color: #fff;
                font-size: 14px;
                font-weight: 600;
                line-height: 1.4;
            }

            .doka-material-quantity {
                margin-top: 5px;
                color: #d4af37;
                font-size: 14px;
                font-weight: 700;
            }

            .doka-material-details {
                margin-top: 5px;
                color: rgba(255, 255, 255, .62);
                font-size: 12px;
                line-height: 1.5;
            }

            .doka-material-link {
                display: inline-block;
                margin-top: 8px;
                color: #e5c158;
                font-size: 12px;
                text-decoration: underline;
                text-underline-offset: 3px;
            }

            .doka-material-link:hover {
                color: #fff;
            }

            .doka-estimate-section-footer {
                display: flex;
                justify-content: flex-end;
                margin-top: 13px;
            }

            .doka-estimate-remove {
                padding: 7px 11px;
                color: rgba(255, 255, 255, .7);
                background: transparent;
                border: 1px solid rgba(255, 255, 255, .2);
                border-radius: 5px;
                cursor: pointer;
                font: inherit;
                font-size: 12px;
                transition: .2s ease;
            }

            .doka-estimate-remove:hover {
                color: #fff;
                border-color: #d4af37;
                background: rgba(212, 175, 55, .1);
            }

            .doka-estimate-empty {
                margin: 0;
                padding: 12px;
                color: rgba(255, 255, 255, .65);
                font-size: 13px;
            }

            @media (max-width: 600px) {
                .doka-estimate {
                    margin-top: 18px;
                }

                .doka-estimate-section-summary {
                    min-height: 49px;
                    padding: 12px 13px;
                }

                .doka-estimate-section-content {
                    padding: 11px;
                }

                .doka-material-item {
                    grid-template-columns: 68px minmax(0, 1fr);
                    gap: 11px;
                    padding: 9px;
                }

                .doka-material-image {
                    width: 68px;
                    height: 68px;
                }

                .doka-material-name {
                    font-size: 13px;
                }

                .doka-material-quantity {
                    font-size: 13px;
                }
            }

            @media print {
                .doka-estimate-section {
                    break-inside: avoid;
                    background: #fff !important;
                    color: #111 !important;
                    border: 1px solid #ccc !important;
                }

                .doka-estimate-section:not([open]) .doka-estimate-section-content {
                    display: block !important;
                }

                .doka-estimate-section-summary,
                .doka-estimate-section-title strong,
                .doka-material-name {
                    color: #111 !important;
                }

                .doka-estimate-remove {
                    display: none !important;
                }
            }
        `;

        document.head.appendChild(style);
    }

    function refresh() {
        renderSummary();
    }

    // Обработчики удаления разделов
    document.addEventListener("click", function (event) {
        const target = event.target;

        if (!target || typeof target.closest !== "function") return;

        const removeButton = target.closest("[data-remove-section]");

        if (!removeButton) return;

        event.preventDefault();
        event.stopPropagation();

        const id = removeButton.getAttribute("data-remove-section");

        if (window.confirm("Удалить сохранённый расчёт этого раздела?")) {
            removeSection(id);
        }
    });

    // Обновление отображения после сохранения
    window.addEventListener(EVENT_NAME, renderSummary);

    // Публичный интерфейс для родительской страницы
    window.DOKAEstimate = {
        saveSection: saveSection,
        removeSection: removeSection,
        clearAll: clearAll,
        getSections: getSections,
        getAggregated: getAggregated,
        refresh: refresh,
        storageKey: STORAGE_KEY
    };

    // Первоначальная отрисовка
    addStyles();

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", renderSummary);
    } else {
        renderSummary();
    }
})();
