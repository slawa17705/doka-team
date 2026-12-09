
(function () {
    "use strict";

    const STORAGE_KEY = "dokaTeamMaterialsEstimate_v1";
    const SESSION_KEY = "dokaTeamActiveSections_v1";
    const EVENT_NAME = "doka:estimate-updated";

    // Активные разделы текущего сеанса
    function loadActiveSections() {
        try {
            const raw = JSON.parse(sessionStorage.getItem(SESSION_KEY));
            return new Set(Array.isArray(raw) ? raw : []);
        } catch (error) {
            return new Set();
        }
    }

    function saveActiveSections(set) {
        try {
            sessionStorage.setItem(
                SESSION_KEY,
                JSON.stringify(Array.from(set))
            );
        } catch (error) {
            console.warn("DOKA-TEAM: не удалось сохранить активные разделы.", error);
        }
    }

    const activeSections = loadActiveSections();

    // Работа с хранилищем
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

    // Очистка и форматирование данных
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

    function formatQuantity(value) {
        return new Intl.NumberFormat("ru-RU", {
            maximumFractionDigits: 2
        }).format(value);
    }

    // Получение активных разделов
    function getSections() {
        const storedSections = readStorage().sections;
        const active = {};

        activeSections.forEach(function (id) {
            if (storedSections[id]) {
                active[id] = storedSections[id];
            }
        });

        return active;
    }

    // Сохранение раздела из дочернего калькулятора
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

        activeSections.add(id);
        saveActiveSections(activeSections);

        return writeStorage(data);
    }

    // Удаление одного раздела
    function removeSection(id) {
        const data = readStorage();
        const sectionId = cleanText(id);

        activeSections.delete(sectionId);
        saveActiveSections(activeSections);

        delete data.sections[sectionId];

        return writeStorage(data);
    }

    // Полная очистка сметы
    function clearAll() {
        activeSections.clear();
        saveActiveSections(activeSections);

        return writeStorage({ sections: {} });
    }

    // Общий список материалов.
    // Одинаковые названия и единицы измерения объединяются.
    function getAggregated() {
        const sections = getSections();
        const grouped = {};

        Object.values(sections).forEach(function (section) {
            (section.items || []).forEach(function (item) {
                const key = [
                    normalize(item.name),
                    normalize(item.unit)
                ].join("|");

                if (!grouped[key]) {
                    grouped[key] = {
                        name: item.name,
                        quantity: 0,
                        unit: item.unit
                    };
                }

                grouped[key].quantity += item.quantity;
            });
        });

        return Object.values(grouped).sort(function (a, b) {
            return a.name.localeCompare(b.name, "ru");
        });
    }

    // Формирование сметы
    function renderSummary() {
        const container = document.getElementById("doka-estimate-summary");

        if (!container) return;

        // Сохраняем состояние раскрытия перед обновлением данных
        const openSections = new Set(
            Array.from(
                container.querySelectorAll("details.doka-estimate-section[open]")
            ).map(function (element) {
                return element.dataset.sectionId;
            })
        );

        const aggregateElement = container.querySelector(
            "details.doka-estimate-aggregate"
        );

        const aggregateOpen = aggregateElement
            ? aggregateElement.open
            : false;

        const sections = Object.values(getSections());
        const materials = getAggregated();

        const totalPositions = sections.reduce(function (sum, section) {
            return sum + (section.items || []).length;
        }, 0);

        // Независимые раскрывающиеся разделы
        const sectionHTML = sections.length
            ? sections.map(function (section) {
                const items = section.items || [];
                const isOpen = openSections.has(section.id);

                const rows = items.map(function (item) {
                    return `
                        <tr>
                            <td>
                                <strong>${escapeHTML(item.name)}</strong>
                                ${item.specification
                                    ? `<small>${escapeHTML(item.specification)}</small>`
                                    : ""}
                            </td>
                            <td>${formatQuantity(item.quantity)}</td>
                            <td>${escapeHTML(item.unit)}</td>
                        </tr>
                    `;
                }).join("");

                return `
                    <details
                        class="doka-estimate-section"
                        data-section-id="${escapeHTML(section.id)}"
                        ${isOpen ? "open" : ""}>

                        <summary class="doka-estimate-section-summary">
                            <span class="doka-estimate-section-title">
                                <strong>${escapeHTML(section.title)}</strong>
                                <small>${items.length} позиций</small>
                            </span>

                            <span
                                class="doka-estimate-section-toggle"
                                aria-hidden="true">
                            </span>
                        </summary>

                        <div class="doka-estimate-section-content">

                            <div class="doka-estimate-section-heading">
                                <strong>Материалы раздела</strong>

                                <button
                                    type="button"
                                    class="doka-estimate-remove"
                                    data-remove-section="${escapeHTML(section.id)}">
                                    Удалить раздел
                                </button>
                            </div>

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
                                        ${rows}
                                    </tbody>
                                </table>
                            </div>

                        </div>
                    </details>
                `;
            }).join("")
            : `
                <p class="doka-estimate-empty">
                    Пока нет активных расчётов. Выполните расчёт в нужном калькуляторе.
                </p>
            `;

        // Общий список материалов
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
            : `
                <p class="doka-estimate-empty">
                    Список материалов пока пуст.
                </p>
            `;

        // Вывод сметы
        container.innerHTML = `
            <div class="doka-estimate">

                <div class="doka-estimate-summary">
                    <div class="doka-estimate-summary-text">
                        <h2>Общая смета черновых материалов</h2>
                        <p>
                            ${sections.length} разделов ·
                            ${totalPositions} позиций в расчётах ·
                            ${materials.length} материалов в сводном списке
                        </p>
                    </div>
                </div>

                <div class="doka-estimate-content">

                    <div class="doka-estimate-heading">
                        <p>Материалы из выбранных калькуляторов</p>

                        <div class="doka-estimate-actions">
                            <button
                                type="button"
                                class="doka-estimate-print">
                                Печать / PDF
                            </button>

                            <button
                                type="button"
                                class="doka-estimate-clear">
                                Очистить смету
                            </button>
                        </div>
                    </div>

                    <div class="doka-estimate-subheading">
                        Расчёты по разделам
                    </div>

                    <div class="doka-estimate-sections">
                        ${sectionHTML}
                    </div>

                    <details
                        class="doka-estimate-aggregate"
                        ${aggregateOpen ? "open" : ""}>

                        <summary class="doka-estimate-aggregate-summary">
                            <span>
                                Общий список материалов (${materials.length})
                            </span>

                            <span
                                class="doka-estimate-section-toggle"
                                aria-hidden="true">
                            </span>
                        </summary>

                        <div class="doka-estimate-aggregate-content">
                            ${materialsHTML}
                        </div>

                    </details>

                </div>
            </div>
        `;

        addStyles();
    }

    // Оформление сметы
    function addStyles() {
        if (document.getElementById("doka-estimate-styles")) return;

        const style = document.createElement("style");
        style.id = "doka-estimate-styles";

        style.textContent =
            ".doka-estimate{margin:35px auto;max-width:1100px;color:#fff;background:#171717;border:1px solid rgba(201,164,92,.4);border-radius:12px;overflow:hidden}" +

            ".doka-estimate-summary{display:flex;justify-content:space-between;align-items:center;gap:20px;padding:22px 25px}" +
            ".doka-estimate-summary-text h2{margin:0 0 8px;color:#d6b36a;font-size:22px}" +
            ".doka-estimate-summary-text p{margin:0;color:#aaa;font-size:13px;line-height:1.5}" +

            ".doka-estimate-content{padding:0 25px 25px;border-top:1px solid rgba(201,164,92,.2)}" +
            ".doka-estimate-heading{display:flex;justify-content:space-between;align-items:center;gap:15px;flex-wrap:wrap;padding:18px 0}" +
            ".doka-estimate-heading p{margin:0;color:#aaa;font-size:14px}" +
            ".doka-estimate-actions{display:flex;flex-wrap:wrap;gap:10px}" +

            ".doka-estimate-subheading{margin:22px 0 12px;padding-bottom:9px;color:#d6b36a;font-size:17px;font-weight:600;border-bottom:1px solid rgba(214,179,106,.2)}" +
            ".doka-estimate-sections{display:grid;gap:12px}" +

            ".doka-estimate-section,.doka-estimate-aggregate{display:block;margin:0;padding:0;overflow:hidden;background:#202020;border:1px solid #383838;border-radius:8px}" +

            ".doka-estimate-section-summary,.doka-estimate-aggregate-summary{display:flex;align-items:center;justify-content:space-between;gap:15px;padding:16px 17px;cursor:pointer;list-style:none;text-align:left;transition:background .2s ease}" +
            ".doka-estimate-section-summary::-webkit-details-marker,.doka-estimate-aggregate-summary::-webkit-details-marker{display:none}" +
            ".doka-estimate-section-summary::marker,.doka-estimate-aggregate-summary::marker{content:''}" +
            ".doka-estimate-section-summary:hover,.doka-estimate-aggregate-summary:hover{background:rgba(214,179,106,.08)}" +

            ".doka-estimate-aggregate{margin-top:20px}" +
            ".doka-estimate-aggregate-summary{color:#d6b36a;font-size:15px;font-weight:600}" +

            ".doka-estimate-section-title strong,.doka-estimate-section-title small{display:block}" +
            ".doka-estimate-section-title strong{color:#d6b36a;font-size:15px}" +
            ".doka-estimate-section-title small{margin-top:4px;color:#999;font-size:12px}" +

            ".doka-estimate-section-toggle{flex:0 0 10px;width:10px;height:10px;border-right:2px solid #d6b36a;border-bottom:2px solid #d6b36a;transform:rotate(45deg);transition:transform .2s ease;margin-top:-5px}" +
            ".doka-estimate-section[open]>.doka-estimate-section-summary .doka-estimate-section-toggle,.doka-estimate-aggregate[open]>.doka-estimate-aggregate-summary .doka-estimate-section-toggle{transform:rotate(225deg);margin-top:5px}" +

            ".doka-estimate-section-content,.doka-estimate-aggregate-content{padding:0 17px 17px;border-top:1px solid #383838}" +
            ".doka-estimate-aggregate-content{padding-top:15px}" +

            ".doka-estimate-section-heading{display:flex;justify-content:space-between;align-items:center;gap:15px;padding-top:14px;margin-bottom:12px}" +
            ".doka-estimate-section-heading strong{color:#aaa;font-size:13px}" +

            ".doka-estimate-actions button,.doka-estimate-remove{flex-shrink:0;padding:9px 13px;color:#d6b36a;background:transparent;border:1px solid #8e713d;border-radius:5px;cursor:pointer;font:inherit;font-size:13px;transition:background .2s ease}" +
            ".doka-estimate-actions button:hover,.doka-estimate-remove:hover{background:rgba(214,179,106,.12)}" +

            ".doka-estimate-table-wrap{width:100%;overflow-x:auto}" +
            ".doka-estimate-table{width:100%;border-collapse:collapse;font-size:14px}" +
            ".doka-estimate-table th,.doka-estimate-table td{padding:12px 10px;text-align:left;border-bottom:1px solid #383838}" +
            ".doka-estimate-table th{color:#d6b36a;font-weight:600;white-space:nowrap}" +
            ".doka-estimate-table td{color:#eee}" +
            ".doka-estimate-table td small{display:block;margin-top:4px;color:#999;font-size:12px}" +

            ".doka-estimate-empty{padding:15px;color:#999;background:#222;border-radius:7px;line-height:1.6;margin:0}" +

            "@media(max-width:600px){" +
                ".doka-estimate-summary{padding:17px}" +
                ".doka-estimate-summary-text h2{font-size:18px}" +
                ".doka-estimate-content{padding:0 15px 18px}" +
                ".doka-estimate-section-summary,.doka-estimate-aggregate-summary{padding:13px 14px}" +
                ".doka-estimate-section-content,.doka-estimate-aggregate-content{padding:0 14px 14px}" +
                ".doka-estimate-aggregate-content{padding-top:12px}" +
                ".doka-estimate-table{font-size:12px;min-width:420px}" +
                ".doka-estimate-table th,.doka-estimate-table td{padding:10px 7px}" +
            "}" +

            "@media print{" +
                ".doka-estimate{background:#fff!important;color:#111!important;border:1px solid #ccc!important}" +
                ".doka-estimate button,.doka-estimate-section-toggle{display:none!important}" +
                ".doka-estimate-section-content,.doka-estimate-aggregate-content{display:block!important}" +
                ".doka-estimate-summary-text h2,.doka-estimate-subheading,.doka-estimate-table th,.doka-estimate-section-title strong{color:#111!important}" +
                ".doka-estimate-table td,.doka-estimate-table th,.doka-estimate-section,.doka-estimate-aggregate{background:#fff!important;color:#111!important;border-color:#ccc!important}" +
            "}";

        document.head.appendChild(style);
    }

    // Обновление отображения
    function refresh() {
        renderSummary();
    }

    // Обработчики кнопок
    document.addEventListener("click", function (event) {
        const target = event.target;

        if (!target || typeof target.closest !== "function") return;

        const removeButton = target.closest("[data-remove-section]");

        if (removeButton) {
            event.preventDefault();
            event.stopPropagation();

            const id = removeButton.getAttribute("data-remove-section");
            removeSection(id);
            return;
        }

        const printButton = target.closest(".doka-estimate-print");

        if (printButton) {
            window.print();
            return;
        }

        const clearButton = target.closest(".doka-estimate-clear");

        if (clearButton) {
            if (window.confirm("Удалить все расчёты и очистить общую смету?")) {
                clearAll();
            }
        }
    });

    // Обновление после изменения данных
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
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", renderSummary);
    } else {
        renderSummary();
    }

})();
