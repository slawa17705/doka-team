(function () {
    "use strict";

    const STORAGE_KEY = "dokaTeamMaterialsEstimate_v1";
    const EVENT_NAME = "doka:estimate-updated";

    function readStorage() {
        try {
            const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
            return data && typeof data === "object" && data.sections
                ? data
                : { sections: {} };
        } catch (error) {
            return { sections: {} };
        }
    }

    function writeStorage(data) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
            window.dispatchEvent(new CustomEvent(EVENT_NAME));
            return true;
        } catch (error) {
            console.error("DOKA-TEAM: не удалось сохранить смету.", error);
            return false;
        }
    }

    function cleanText(value) {
        return String(value == null ? "" : value).trim();
    }

    function cleanNumber(value) {
        const number = Number(value);
        return Number.isFinite(number) && number > 0 ? number : 0;
    }

    function normalize(value) {
        return cleanText(value)
            .toLowerCase()
            .replace(/ё/g, "е")
            .replace(/\s+/g, " ");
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

    function getSections() {
        return readStorage().sections;
    }

    /*
     * Сохраняет результаты одного калькулятора.
     * Повторное сохранение заменяет предыдущие результаты этого раздела.
     */
    function saveSection(section) {
        if (!section || !section.id) {
            console.error("DOKA-TEAM: не указан ID раздела сметы.");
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
                    specification: cleanText(item.specification)
                };
            }).filter(function (item) {
                return item.name && item.quantity > 0 && item.unit;
            })
            : [];

        const data = readStorage();

        data.sections[id] = {
            id: id,
            title: cleanText(section.title || id),
            updatedAt: new Date().toISOString(),
            items: items
        };

        return writeStorage(data);
    }

    function removeSection(id) {
        const data = readStorage();
        delete data.sections[cleanText(id)];
        return writeStorage(data);
    }

    function clearAll() {
        return writeStorage({ sections: {} });
    }

    /*
     * Объединяем только одинаковые материалы:
     * название + единица измерения + характеристика.
     */
    function getAggregated() {
        const sections = getSections();
        const grouped = {};

        Object.values(sections).forEach(function (section) {
            (section.items || []).forEach(function (item) {
                const key = [
                    normalize(item.name),
                    normalize(item.unit),
                    normalize(item.specification)
                ].join("|");

                if (!grouped[key]) {
                    grouped[key] = {
                        name: item.name,
                        quantity: 0,
                        unit: item.unit,
                        category: item.category,
                        specification: item.specification,
                        sections: []
                    };
                }

                grouped[key].quantity += item.quantity;

                if (!grouped[key].sections.includes(section.title)) {
                    grouped[key].sections.push(section.title);
                }
            });
        });

        return Object.values(grouped).sort(function (a, b) {
            return a.category.localeCompare(b.category, "ru");
        });
    }

    function formatQuantity(value) {
        return new Intl.NumberFormat("ru-RU", {
            maximumFractionDigits: 2
        }).format(value);
    }

    function renderSummary() {
        const container = document.getElementById("doka-estimate-summary");
        if (!container) return;

        const sections = Object.values(getSections());
        const materials = getAggregated();

        const sectionHTML = sections.length
            ? sections.map(function (section) {
                const count = (section.items || []).length;

                return `
                    <div class="doka-estimate-section">
                        <div>
                            <strong>${escapeHTML(section.title)}</strong>
                            <small>${count} позиций</small>
                        </div>
                        <button
                            type="button"
                            class="doka-estimate-remove"
                            data-remove-section="${escapeHTML(section.id)}"
                            aria-label="Удалить раздел ${escapeHTML(section.title)}">
                            Удалить
                        </button>
                    </div>
                `;
            }).join("")
            : `<p class="doka-estimate-empty">Пока нет сохранённых расчётов. Добавьте материалы из любого калькулятора.</p>`;

        const materialsHTML = materials.length
            ? `
                <div class="doka-estimate-table-wrap">
                    <table class="doka-estimate-table">
                        <thead>
                            <tr>
                                <th>Материал</th>
                                <th>Количество</th>
                                <th>Ед.</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${materials.map(function (item) {
                                return `
                                    <tr>
                                        <td>
                                            <strong>${escapeHTML(item.name)}</strong>
                                            ${item.specification
                                                ? `<small>${escapeHTML(item.specification)}</small>`
                                                : ""}
                                            <small>${escapeHTML(item.category)}</small>
                                        </td>
                                        <td>${formatQuantity(item.quantity)}</td>
                                        <td>${escapeHTML(item.unit)}</td>
                                    </tr>
                                `;
                            }).join("")}
                        </tbody>
                    </table>
                </div>
            `
            : "";

        container.innerHTML = `
            <section class="doka-estimate">
                <div class="doka-estimate-heading">
                    <div>
                        <h2>Общая смета черновых материалов</h2>
                        <p>Сводный список материалов из всех калькуляторов</p>
                    </div>
                    <button type="button" class="doka-estimate-clear">
                        Очистить смету
                    </button>
                </div>

                <div class="doka-estimate-subheading">Расчёты по разделам</div>
                <div class="doka-estimate-sections">
                    ${sectionHTML}
                </div>

                <div class="doka-estimate-subheading">Общий список материалов</div>
                ${materialsHTML}

                ${!materials.length
                    ? `<p class="doka-estimate-empty">Список материалов появится после сохранения первого расчёта.</p>`
                    : ""}
            </section>
        `;

        addStyles();
    }

    function addStyles() {
        if (document.getElementById("doka-estimate-styles")) return;

        const style = document.createElement("style");
        style.id = "doka-estimate-styles";

        style.textContent = `
            .doka-estimate {
                margin: 35px auto;
                padding: 25px;
                max-width: 1100px;
                color: #fff;
                background: #171717;
                border: 1px solid rgba(201, 164, 92, .35);
                border-radius: 12px;
            }

            .doka-estimate-heading {
                display: flex;
                justify-content: space-between;
                align-items: flex-start;
                gap: 20px;
                flex-wrap: wrap;
                margin-bottom: 25px;
            }

            .doka-estimate-heading h2 {
                margin: 0 0 8px;
                color: #d6b36a;
                font-size: 24px;
            }

            .doka-estimate-heading p {
                margin: 0;
                color: #aaa;
                font-size: 14px;
            }

            .doka-estimate-subheading {
                margin: 25px 0 12px;
                color: #d6b36a;
                font-size: 17px;
                font-weight: 600;
            }

            .doka-estimate-sections {
                display: grid;
                gap: 8px;
            }

            .doka-estimate-section {
                display: flex;
                justify-content: space-between;
                align-items: center;
                gap: 15px;
                padding: 12px 15px;
                background: #222;
                border: 1px solid #383838;
                border-radius: 7px;
            }

            .doka-estimate-section strong,
            .doka-estimate-section small {
                display: block;
            }

            .doka-estimate-section small {
                margin-top: 4px;
                color: #999;
                font-size: 12px;
            }

            .doka-estimate button {
                padding: 9px 13px;
                color: #d6b36a;
                background: transparent;
                border: 1px solid #8e713d;
                border-radius: 5px;
                cursor: pointer;
                font: inherit;
                font-size: 13px;
            }

            .doka-estimate button:hover {
                background: rgba(214, 179, 106, .12);
            }

            .doka-estimate-table-wrap {
                overflow-x: auto;
            }

            .doka-estimate-table {
                width: 100%;
                border-collapse: collapse;
                font-size: 14px;
            }

            .doka-estimate-table th,
            .doka-estimate-table td {
                padding: 13px 10px;
                text-align: left;
                border-bottom: 1px solid #383838;
            }

            .doka-estimate-table th {
                color: #d6b36a;
                font-weight: 600;
            }

            .doka-estimate-table td small {
                display: block;
                margin-top: 4px;
                color: #999;
                font-size: 12px;
            }

            .doka-estimate-empty {
                padding: 15px;
                color: #999;
                background: #222;
                border-radius: 7px;
                line-height: 1.6;
            }

            @media (max-width: 600px) {
                .doka-estimate {
                    padding: 16px;
                }

                .doka-estimate-heading h2 {
                    font-size: 20px;
                }

                .doka-estimate-table {
                    font-size: 13px;
                }
            }
        `;

        document.head.appendChild(style);
    }

    function refresh() {
        renderSummary();
    }

    document.addEventListener("click", function (event) {
        const removeButton = event.target.closest("[data-remove-section]");

        if (removeButton) {
            const id = removeButton.getAttribute("data-remove-section");
            removeSection(id);
            return;
        }

        const clearButton = event.target.closest(".doka-estimate-clear");

        if (clearButton) {
            if (window.confirm("Удалить все расчёты и очистить общую смету?")) {
                clearAll();
            }
        }
    });

    window.addEventListener(EVENT_NAME, renderSummary);

    window.DOKAEstimate = {
        saveSection: saveSection,
        removeSection: removeSection,
        clearAll: clearAll,
        getSections: getSections,
        getAggregated: getAggregated,
        refresh: refresh,
        storageKey: STORAGE_KEY
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", renderSummary);
    } else {
        renderSummary();
    }
})();
