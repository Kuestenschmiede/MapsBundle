<?php

namespace Contao {
    class Backend
    {
        protected $Database;
        protected $User;

        public function __construct()
        {
        }

        public function import($class, $alias = null)
        {
            $property = $alias ?? $class;
            $this->$property = new $class();
        }

        public function redirect($url)
        {
        }

        public function addToUrl($url)
        {
            return $url;
        }
    }

    class BackendUser
    {
        public $isAdmin = true;
    }

    class DC_Table
    {
        public static $clearedRecords = [];
        public $activeRecord;
        public $id;

        public function __construct($table)
        {
        }

        public static function clearCurrentRecordCache($id, $table)
        {
            self::$clearedRecords[] = [$id, $table];
        }
    }

    class Input
    {
        public static $values = [];

        public static function get($key)
        {
            return self::$values[$key] ?? null;
        }
    }

    class StringUtil
    {
        public static function specialchars($value)
        {
            return $value;
        }
    }

    class Image
    {
        public static function getHtml($icon, $label = '')
        {
            return '';
        }
    }

    class Versions
    {
        public function __construct($table, $id)
        {
        }

        public function initialize()
        {
        }
    }
}

namespace {
    require dirname(__DIR__, 4) . '/src/Classes/Contao/Callbacks/TlC4gMaps.php';

    class ToggleVisibilityTestDatabase
    {
        public $records;
        public $updates = [];

        public function __construct(array $records)
        {
            $this->records = $records;
        }

        public function prepare($query)
        {
            return new ToggleVisibilityTestStatement($this, $query);
        }
    }

    class ToggleVisibilityTestStatement
    {
        private $database;
        private $query;

        public function __construct($database, $query)
        {
            $this->database = $database;
            $this->query = $query;
        }

        public function execute(...$values)
        {
            if (str_starts_with($this->query, 'UPDATE')) {
                $id = end($values);
                $published = str_contains($this->query, "published='1'") ? 1 : 0;
                $this->database->updates[] = [$id, $published];
                $this->database->records[$id]['published'] = $published;

                return $this;
            }

            if (str_starts_with($this->query, 'SELECT')) {
                return new ToggleVisibilityTestResult($this->database->records[$values[0]] ?? false);
            }

            return $this;
        }
    }

    class ToggleVisibilityTestResult
    {
        private $record;

        public function __construct($record)
        {
            $this->record = $record;
        }

        public function fetchAssoc()
        {
            return $this->record;
        }
    }

    class ToggleVisibilityTestCallback
    {
        public static $dataContainer;

        public function onSubmit(\Contao\DC_Table $dc)
        {
            self::$dataContainer = $dc;
        }
    }

    class ToggleVisibilityTestController extends \con4gis\MapsBundle\Classes\Contao\Callbacks\TlC4gMaps
    {
        public function __construct($database)
        {
            parent::__construct();
            $this->Database = $database;
        }

        public function database()
        {
            return $this->Database;
        }
    }

    function assertToggleVisibilityTest($condition, $message)
    {
        if (!$condition) {
            throw new \RuntimeException($message);
        }
    }

    function createToggleVisibilityTestController(array $records)
    {
        $GLOBALS['TL_DCA']['tl_c4g_maps'] = [
            'fields' => ['published' => ['save_callback' => []]],
            'config' => ['onsubmit_callback' => []],
        ];

        return new ToggleVisibilityTestController(new ToggleVisibilityTestDatabase($records));
    }

    $controller = createToggleVisibilityTestController([
        41 => ['id' => 41, 'published' => 0, 'pwa_push_on_publish' => 0],
    ]);
    $GLOBALS['TL_DCA']['tl_c4g_maps']['config']['onsubmit_callback'] = [[ToggleVisibilityTestCallback::class, 'onSubmit']];
    $controller->toggleVisibility(41, true);
    $dataContainer = ToggleVisibilityTestCallback::$dataContainer;
    assertToggleVisibilityTest($dataContainer instanceof \Contao\DC_Table, 'A missing data container must be created.');
    assertToggleVisibilityTest($dataContainer->id === 41, 'The callback data container must target the toggled record.');
    assertToggleVisibilityTest($dataContainer->activeRecord->published === 1, 'The callback must receive the updated published state.');
    assertToggleVisibilityTest(\Contao\DC_Table::$clearedRecords[0] === [41, 'tl_c4g_maps'], 'The toggled record cache must be cleared.');

    $controller = createToggleVisibilityTestController([
        73 => ['id' => 73, 'published' => 1, 'pwa_push_on_publish' => 0],
    ]);
    $existingDataContainer = new \Contao\DC_Table('tl_c4g_maps');
    $existingDataContainer->id = 12;
    $existingDataContainer->activeRecord = (object) ['id' => 12, 'published' => 1];
    $receivedDataContainer = null;
    $GLOBALS['TL_DCA']['tl_c4g_maps']['config']['onsubmit_callback'] = [
        static function (\Contao\DC_Table $dc) use (&$receivedDataContainer) {
            $receivedDataContainer = $dc;
        },
    ];
    $controller->toggleVisibility(73, false, $existingDataContainer);
    assertToggleVisibilityTest($receivedDataContainer === $existingDataContainer, 'Callable callbacks must receive the existing data container.');
    assertToggleVisibilityTest($receivedDataContainer->id === 73, 'The data container ID must be the toggled record ID.');
    assertToggleVisibilityTest($receivedDataContainer->activeRecord->published === 0, 'The existing data container must receive the updated record.');

    $controller = createToggleVisibilityTestController([
        86 => ['id' => 86, 'published' => 0, 'pwa_push_on_publish' => 0],
    ]);
    \Contao\Input::$values = ['tid' => 86, 'state' => 1, 'rt' => 'token'];
    $controller->toggleIcon(['id' => 19, 'published' => 0], '', '', '', '', '');
    assertToggleVisibilityTest($controller->database()->updates === [[86, 1]], 'The visibility action must update tid, not the displayed row ID.');

    echo "Toggle visibility regression tests passed.\n";
}